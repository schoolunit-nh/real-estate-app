from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, or_, select

from ..database import get_session
from ..models.deal import Inspection
from ..models.ops import AgentCancellationLog, OpsReviewCase
from ..models.property import Property
from ..models.user import User
from ..rbac import get_current_user, require_permission
from ..schemas.deal import (
    BookingPaymentInitRequest,
    BookingPaymentInitResponse,
    InspectionAcceptRequest,
    InspectionCancelOrNoShowRequest,
    InspectionCreate,
    InspectionDeclineRequest,
    InspectionProposeTimeRequest,
    InspectionRead,
    InspectionUpdate,
    PriorityRebookRequest,
    PrioritySlotOption,
)
from ..security import new_id, to_utc_naive, utc_now
from ..services.booking_payments import (
    ACTIVE_SLOT_STATUSES,
    CANCELLABLE_STATUSES,
    CONFIRMED_VIEWING_STATUSES,
    accept_inspection_booking,
    build_fee_snapshot,
    compute_response_deadline,
    decline_inspection_booking,
    expire_overdue_inspections,
    get_or_create_ops_settings,
    initialize_booking_payment,
    sync_inspection_expiration,
)
from ..services.hydrators import hydrate_inspections
from ..services.notifications import notify_user
from ..services.review_moderation import create_review_prompt_if_needed

router = APIRouter(prefix="/api/inspections", tags=["inspections"])


def _has_host_overlap(
    session: Session,
    host_id: str,
    scheduled_at: datetime,
    exclude_id: Optional[str] = None,
) -> bool:
    expire_overdue_inspections(session, host_id=host_id)
    window_start = scheduled_at - timedelta(minutes=59)
    window_end = scheduled_at + timedelta(minutes=59)
    stmt = select(Inspection).where(
        Inspection.host_id == host_id,
        Inspection.status.in_(ACTIVE_SLOT_STATUSES),
        Inspection.scheduled_at >= window_start,
        Inspection.scheduled_at <= window_end,
    )
    if exclude_id:
        stmt = stmt.where(Inspection.id != exclude_id)
    return session.exec(stmt).first() is not None


def _can_manage_as_host(user: User, item: Inspection, prop: Optional[Property]) -> bool:
    if user.role == "admin":
        return True
    if user.id == item.host_id:
        return True
    return prop is not None and user.id in {prop.landlord_id, prop.agent_id}


def _check_cancellation_pattern(session: Session, agent: User) -> Optional[OpsReviewCase]:
    cfg = get_or_create_ops_settings(session)
    cutoff = utc_now() - timedelta(days=cfg.cancellation_window_days)
    recent_logs = session.exec(
        select(AgentCancellationLog).where(
            AgentCancellationLog.agent_id == agent.id,
            AgentCancellationLog.created_at >= cutoff,
        )
    ).all()
    if len(recent_logs) < cfg.cancellation_threshold_count:
        return None

    existing_open = session.exec(
        select(OpsReviewCase).where(
            OpsReviewCase.agent_id == agent.id,
            OpsReviewCase.trigger_type == "cancellation_pattern",
            OpsReviewCase.status == "open",
        )
    ).first()
    if existing_open:
        existing_open.summary = (
            f"{len(recent_logs)} cancellations/no-shows in the last {cfg.cancellation_window_days} days "
            f"(threshold: {cfg.cancellation_threshold_count})."
        )
        session.add(existing_open)
        return existing_open

    case = OpsReviewCase(
        id=new_id(),
        agent_id=agent.id,
        trigger_type="cancellation_pattern",
        status="open",
        summary=(
            f"{len(recent_logs)} cancellations/no-shows in the last {cfg.cancellation_window_days} days "
            f"(threshold: {cfg.cancellation_threshold_count})."
        ),
    )
    session.add(case)
    return case


@router.get("/fee-preview/{property_id}")
def preview_inspection_fee(
    property_id: str,
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    cfg = get_or_create_ops_settings(session)
    inspection_fee, platform_fee, total_fee, _ = build_fee_snapshot(prop, cfg, utc_now())
    return {
        "inspection_mode": getattr(prop, "inspection_mode", "optional") or "optional",
        "inspection_fee_ngn": inspection_fee,
        "platform_fee_ngn": platform_fee,
        "total_fee_ngn": total_fee,
        "currency": "NGN",
    }


@router.post("", response_model=InspectionRead, status_code=201)
def book_inspection(
    payload: InspectionCreate,
    user: User = Depends(require_permission("inspections.book")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, payload.property_id)
    if not prop or prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="Inspections can only be booked for published or reserved properties")
    if getattr(prop, "inspection_mode", "optional") == "disabled":
        raise HTTPException(status_code=400, detail="Inspections are not enabled for this listing.")

    sched = to_utc_naive(payload.scheduled_at)
    if sched <= utc_now():
        raise HTTPException(status_code=400, detail="Inspection date and time must be in the future")

    host_id = prop.agent_id or prop.landlord_id or prop.created_by_id
    if host_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot book an inspection on your own listing")

    host = session.get(User, host_id)
    if not host or not host.is_active or host.is_suspended:
        raise HTTPException(status_code=400, detail="The listing representative is currently unavailable")

    now = utc_now()
    expire_overdue_inspections(session, now=now, host_id=host_id, customer_id=user.id)

    if _has_host_overlap(session, host_id, sched):
        raise HTTPException(
            status_code=409,
            detail="This representative already has a viewing booked near that time. Please pick another slot.",
        )

    dup_customer = session.exec(
        select(Inspection).where(
            Inspection.property_id == prop.id,
            Inspection.customer_id == user.id,
            Inspection.status.in_(ACTIVE_SLOT_STATUSES),
            Inspection.scheduled_at >= sched - timedelta(minutes=59),
            Inspection.scheduled_at <= sched + timedelta(minutes=59),
        )
    ).first()
    if dup_customer:
        raise HTTPException(status_code=409, detail="You already have an active viewing scheduled for this time")

    cfg = get_or_create_ops_settings(session)
    response_deadline = compute_response_deadline(now, sched, cfg.booking_response_window_hours)
    inspection_fee, platform_fee, total_fee, fee_snapshot = build_fee_snapshot(prop, cfg, now)

    item = Inspection(
        id=new_id(),
        property_id=prop.id,
        customer_id=user.id,
        host_id=host_id,
        scheduled_at=sched,
        mode=payload.mode,
        status="pending_advertiser",
        notes=payload.notes.strip(),
        response_deadline=response_deadline,
        inspection_fee_ngn=inspection_fee,
        platform_fee_ngn=platform_fee,
        total_fee_ngn=total_fee,
        fee_currency="NGN",
        fee_snapshot_json=fee_snapshot,
        created_at=now,
        updated_at=now,
    )
    session.add(item)
    fee_note = f" (Viewing fee snapshot: ₦{total_fee:,})" if total_fee > 0 else ""
    notify_user(
        session,
        user=host,
        category="inspection",
        title="New viewing request (24h response window)",
        body=(
            f"{user.name} requested a {payload.mode.replace('_', ' ')} viewing for {prop.title}{fee_note}. "
            f"Respond before {response_deadline.strftime('%d %b %Y, %H:%M UTC')}."
        ),
        target_route="/studio/deals",
        send_push=True,
        send_email=False,
        metadata={"inspection_id": item.id, "property_id": prop.id},
    )
    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.post("/expire-overdue")
def sweep_overdue_inspections(
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    expired_count = expire_overdue_inspections(session, commit=True)
    return {"expired_count": expired_count}


@router.get("", response_model=List[InspectionRead])
def list_inspections(
    status: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    expire_overdue_inspections(session, commit=True)
    if user.role == "admin":
        stmt = select(Inspection)
    else:
        owned_prop_ids = session.exec(
            select(Property.id).where(
                or_(
                    Property.landlord_id == user.id,
                    Property.agent_id == user.id,
                )
            )
        ).all()
        conditions = [Inspection.customer_id == user.id, Inspection.host_id == user.id]
        if owned_prop_ids:
            conditions.append(Inspection.property_id.in_(owned_prop_ids))
        stmt = select(Inspection).where(or_(*conditions))
    if status:
        stmt = stmt.where(Inspection.status == status)
    stmt = stmt.order_by(Inspection.scheduled_at.asc()).offset(offset).limit(limit)
    return hydrate_inspections(session, session.exec(stmt).all())


@router.get("/{inspection_id}", response_model=InspectionRead)
def get_inspection(
    inspection_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    prop = session.get(Property, item.property_id)
    if (
        user.role != "admin"
        and user.id not in {item.customer_id, item.host_id}
        and not (prop is not None and user.id in {prop.landlord_id, prop.agent_id})
    ):
        raise HTTPException(status_code=403, detail="Not authorized to view this inspection")
    if sync_inspection_expiration(session, item):
        session.commit()
        session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.post("/{inspection_id}/accept", response_model=InspectionRead)
def accept_inspection(
    inspection_id: str,
    payload: Optional[InspectionAcceptRequest] = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    prop = session.get(Property, item.property_id)
    if not _can_manage_as_host(user, item, prop):
        raise HTTPException(status_code=403, detail="Only the responsible advertiser or admin can accept a booking")
    accept_inspection_booking(
        session,
        item=item,
        actor=user,
        notes=payload.notes if payload else None,
    )
    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.post("/{inspection_id}/decline", response_model=InspectionRead)
def decline_inspection(
    inspection_id: str,
    payload: Optional[InspectionDeclineRequest] = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    prop = session.get(Property, item.property_id)
    if not _can_manage_as_host(user, item, prop):
        raise HTTPException(status_code=403, detail="Only the responsible advertiser or admin can decline a booking")
    decline_inspection_booking(
        session,
        item=item,
        actor=user,
        reason=payload.reason if payload else "",
    )
    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.post("/{inspection_id}/propose-time", response_model=InspectionRead)
def propose_inspection_time(
    inspection_id: str,
    payload: InspectionProposeTimeRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    prop = session.get(Property, item.property_id)
    if not _can_manage_as_host(user, item, prop):
        raise HTTPException(status_code=403, detail="Only the responsible advertiser or admin can propose another time")
    if item.status not in {"pending_advertiser", "reschedule_proposed", "confirmed"}:
        raise HTTPException(status_code=400, detail=f"Cannot propose a new time while booking is '{item.status}'")

    proposed_dt = to_utc_naive(payload.scheduled_at)
    if proposed_dt <= utc_now():
        raise HTTPException(status_code=400, detail="Proposed viewing time must be in the future")
    if _has_host_overlap(session, item.host_id, proposed_dt, exclude_id=item.id):
        raise HTTPException(status_code=409, detail="You already have another viewing near that time")

    now = utc_now()
    item.proposed_scheduled_at = proposed_dt
    item.proposed_by_role = user.role
    item.proposal_note = payload.note.strip()
    item.status = "reschedule_proposed"
    item.updated_at = now
    session.add(item)

    customer = session.get(User, item.customer_id)
    if customer and customer.id != user.id:
        notify_user(
            session,
            user=customer,
            category="inspection",
            title="New viewing time proposed",
            body=f"{user.name} suggested {proposed_dt.strftime('%d %b %Y, %H:%M UTC')} for {prop.title if prop else 'your viewing'}.",
            target_route="/account",
            send_push=True,
            send_email=True,
            metadata={"inspection_id": item.id, "property_id": item.property_id},
        )

    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.post("/{inspection_id}/accept-proposal", response_model=InspectionRead)
def accept_proposed_inspection_time(
    inspection_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    if user.role != "admin" and user.id != item.customer_id:
        raise HTTPException(status_code=403, detail="Only the customer or admin can accept a proposed viewing time")
    if item.status != "reschedule_proposed" or not item.proposed_scheduled_at:
        raise HTTPException(status_code=400, detail="No proposed viewing time to accept")

    item.scheduled_at = item.proposed_scheduled_at
    item.proposed_scheduled_at = None
    item.proposed_by_role = None
    item.proposal_note = ""
    accept_inspection_booking(session, item=item, actor=user)
    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.post("/{inspection_id}/pay", response_model=BookingPaymentInitResponse)
def pay_for_inspection(
    inspection_id: str,
    payload: Optional[BookingPaymentInitRequest] = None,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    if user.role != "admin" and user.id != item.customer_id:
        raise HTTPException(status_code=403, detail="Only the booking renter can initiate payment")
    renter = session.get(User, item.customer_id) or user
    payment, updated_booking = initialize_booking_payment(
        session,
        booking=item,
        renter=renter,
        callback_url=payload.callback_url if payload else None,
    )
    return BookingPaymentInitResponse(
        booking_id=updated_booking.id,
        payment_id=payment.id,
        reference=payment.reference,
        amount_ngn=payment.amount_ngn,
        currency=payment.currency,
        authorization_url=payment.authorization_url or "",
        payment_deadline=updated_booking.payment_deadline,
    )


@router.patch("/{inspection_id}", response_model=InspectionRead)
def update_inspection(
    inspection_id: str,
    payload: InspectionUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")

    if sync_inspection_expiration(session, item):
        session.commit()
        raise HTTPException(
            status_code=400,
            detail="This booking has expired because its deadline elapsed.",
        )

    prop = session.get(Property, item.property_id)
    is_partner_owner = prop is not None and user.id in {prop.landlord_id, prop.agent_id}
    if user.role != "admin" and user.id not in {item.customer_id, item.host_id} and not is_partner_owner:
        raise HTTPException(status_code=403, detail="Not authorized to update this inspection")

    is_customer_only = user.id == item.customer_id and user.role != "admin" and not is_partner_owner and user.id != item.host_id
    if is_customer_only and payload.status not in {"cancelled", "completed"}:
        raise HTTPException(status_code=403, detail="Customers can only cancel or confirm a completed viewing")
    if is_customer_only and payload.status == "completed" and to_utc_naive(item.scheduled_at) > utc_now():
        raise HTTPException(status_code=400, detail="You can confirm viewing attendance after the scheduled time has started")

    if not is_customer_only and user.role != "admin" and payload.status == "cancelled":
        raise HTTPException(
            status_code=400,
            detail="Hosts must use /cancel-or-noshow to cancel or log a no-show",
        )

    if payload.status in {"accepted", "confirmed"}:
        accept_inspection_booking(session, item=item, actor=user, notes=payload.notes)
        session.commit()
        session.refresh(item)
        return hydrate_inspections(session, [item])[0]

    if payload.status == "completed" and item.status not in CONFIRMED_VIEWING_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot transition inspection from '{item.status}' to 'completed'",
        )
    if payload.status == "cancelled" and item.status not in CANCELLABLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot transition inspection from '{item.status}' to 'cancelled'",
        )

    now = utc_now()
    item.status = payload.status
    item.updated_at = now
    if payload.status == "completed":
        if is_customer_only:
            item.customer_confirmed_at = now
        else:
            item.host_confirmed_at = now
    if payload.notes is not None:
        item.notes = payload.notes.strip()

    if payload.status == "cancelled":
        item.cancelled_by_role = "customer" if is_customer_only else user.role
        host = session.get(User, item.host_id)
        if host and host.id != user.id:
            notify_user(
                session,
                user=host,
                category="cancellation",
                title="Customer cancelled viewing",
                body=f"The customer cancelled their scheduled viewing for {prop.title if prop else 'a listing'}.",
                target_route="/studio/deals",
                send_push=True,
                send_email=False,
                metadata={"inspection_id": item.id},
            )

    # If a viewing is completed, create a review prompt & follow-up check-in
    if payload.status == "completed":
        customer = session.get(User, item.customer_id)
        if customer and prop:
            trigger = "rebook_followup" if item.priority_rebook_of_id else "after_viewing"
            create_review_prompt_if_needed(
                session,
                user_id=customer.id,
                property_id=prop.id,
                agent_id=item.host_id,
                trigger_type=trigger,
                inspection_id=item.id,
            )
            if not item.follow_up_prompted:
                item.follow_up_prompted = True
                if item.priority_rebook_of_id:
                    notify_user(
                        session,
                        user=customer,
                        category="review_prompt",
                        title="How did your rebooked viewing go?",
                        body=f"Quick check-in after your priority viewing of {prop.title}. Tap to rate your experience.",
                        target_route=f"/account?review_inspection={item.id}",
                        send_push=True,
                        send_email=False,
                        metadata={"inspection_id": item.id, "property_id": prop.id},
                    )
                else:
                    notify_user(
                        session,
                        user=customer,
                        category="review_prompt",
                        title="Rate your recent viewing",
                        body=f"Your viewing of {prop.title} is complete. Share a quick verified review.",
                        target_route=f"/account?review_inspection={item.id}",
                        send_push=True,
                        send_email=False,
                        metadata={"inspection_id": item.id, "property_id": prop.id},
                    )

    session.add(item)
    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.post("/{inspection_id}/cancel-or-noshow", response_model=InspectionRead)
def cancel_or_mark_noshow(
    inspection_id: str,
    payload: InspectionCancelOrNoShowRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Handles cancellation or no-show: logs ops record when agent/host is at fault, notifies customer, and enables priority rebook."""
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    if sync_inspection_expiration(session, item):
        session.commit()
        raise HTTPException(
            status_code=400,
            detail="Cannot cancel or mark no-show for an expired booking.",
        )
    if user.role != "admin" and user.id not in {item.customer_id, item.host_id}:
        raise HTTPException(status_code=403, detail="Not authorized to update this inspection")
    if item.status not in CANCELLABLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot cancel or mark no-show for inspection in '{item.status}' status",
        )

    reason = payload.reason.strip()
    if not reason:
        raise HTTPException(status_code=400, detail="Please provide a cancellation or no-show reason")

    now = utc_now()
    sched_naive = to_utc_naive(item.scheduled_at)
    notice_minutes = int((sched_naive - now).total_seconds() // 60)

    if payload.is_no_show and user.id == item.customer_id and user.role != "admin":
        if item.status not in CONFIRMED_VIEWING_STATUSES:
            raise HTTPException(status_code=400, detail="Only confirmed or paid viewings can be reported as a no-show")
        if sched_naive > now:
            raise HTTPException(status_code=400, detail="You can only report a no-show after the scheduled viewing time")

    if payload.no_show_party == "customer" and (user.id == item.host_id or user.role == "admin"):
        is_agent_fault = False
        actor_role = "customer"
    elif user.id == item.host_id:
        is_agent_fault = True
        host = session.get(User, item.host_id)
        actor_role = host.role if host else "agent"
    elif payload.is_no_show and user.id == item.customer_id:
        is_agent_fault = True
        actor_role = "agent"
    elif user.role == "admin":
        is_agent_fault = True
        actor_role = "admin"
    else:
        is_agent_fault = False
        actor_role = "customer"

    item.status = "no_show" if payload.is_no_show else "cancelled"
    item.cancelled_by_role = actor_role
    item.cancellation_reason = reason
    item.notice_minutes = notice_minutes
    item.is_no_show = payload.is_no_show
    item.updated_at = now

    if is_agent_fault:
        item.priority_rebook_eligible = True
        agent = session.get(User, item.host_id)
        customer = session.get(User, item.customer_id)
        prop = session.get(Property, item.property_id)

        existing_log = session.exec(
            select(AgentCancellationLog).where(AgentCancellationLog.inspection_id == item.id)
        ).first()
        if not existing_log:
            session.add(
                AgentCancellationLog(
                    id=new_id(),
                    agent_id=item.host_id,
                    inspection_id=item.id,
                    reason=reason,
                    notice_minutes=notice_minutes,
                    is_no_show=payload.is_no_show,
                )
            )
            session.flush()

        if agent:
            _check_cancellation_pattern(session, agent)

        if customer and prop:
            apology_title = (
                f"Sorry - your viewing of {prop.title} was missed"
                if payload.is_no_show
                else f"Sorry - your viewing of {prop.title} was cancelled"
            )
            apology_body = (
                f"We're sorry for the disruption. Your host could not make your viewing ({reason}). "
                f"We've held the earliest priority slots for you - pick a new time with the same agent or a different verified agent."
            )
            notify_user(
                session,
                user=customer,
                category="cancellation",
                title=apology_title,
                body=apology_body,
                target_route=f"/account?priority_rebook={item.id}",
                send_push=True,
                send_email=True,
                metadata={"inspection_id": item.id, "property_id": prop.id},
            )
    else:
        host = session.get(User, item.host_id)
        prop = session.get(Property, item.property_id)
        if host and host.id != user.id:
            notify_user(
                session,
                user=host,
                category="cancellation",
                title="Customer viewing update",
                body=f"Viewing for {prop.title if prop else 'a listing'} marked {item.status.replace('_', ' ')}: {reason}",
                target_route="/studio/deals",
                send_push=True,
                send_email=False,
                metadata={"inspection_id": item.id},
            )

    session.add(item)
    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.get("/{inspection_id}/priority-slots", response_model=List[PrioritySlotOption])
def get_priority_rebook_slots(
    inspection_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Returns earliest held priority slots for the same agent and alternative verified agents."""
    item = session.get(Inspection, inspection_id)
    if not item:
        raise HTTPException(status_code=404, detail="Inspection not found")
    if user.role != "admin" and user.id != item.customer_id:
        raise HTTPException(status_code=403, detail="Only the customer can view priority rebook slots")
    if not item.priority_rebook_eligible:
        raise HTTPException(status_code=400, detail="This inspection is not eligible for priority rebooking")

    same_host = session.get(User, item.host_id)
    alt_agents = session.exec(
        select(User).where(
            User.role.in_(["agent", "landlord"]),
            User.id != item.host_id,
            User.is_active == True,  # noqa: E712
            User.is_suspended == False,  # noqa: E712
        )
    ).all()[:3]

    hosts: List[tuple[User, bool]] = []
    if same_host and same_host.is_active and not same_host.is_suspended:
        hosts.append((same_host, True))
    for alt in alt_agents:
        hosts.append((alt, False))

    now = utc_now()
    base_day = (now + timedelta(days=1)).replace(hour=10, minute=0, second=0, microsecond=0)
    slots: List[PrioritySlotOption] = []
    for host, is_same in hosts:
        for day_offset in (0, 1):
            for hour in (10, 14):
                slot_time = (base_day + timedelta(days=day_offset)).replace(hour=hour)
                if _has_host_overlap(session, host.id, slot_time):
                    continue
                slots.append(
                    PrioritySlotOption(
                        host_id=host.id,
                        host_name=host.name,
                        agency_name=host.agency_name,
                        is_same_agent=is_same,
                        scheduled_at=slot_time,
                    )
                )
    return slots


@router.post("/{inspection_id}/priority-rebook", response_model=InspectionRead, status_code=201)
def priority_rebook_inspection(
    inspection_id: str,
    payload: PriorityRebookRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Customer picks first from held priority slots with same agent or a new verified agent."""
    original = session.get(Inspection, inspection_id)
    if not original:
        raise HTTPException(status_code=404, detail="Original inspection not found")
    if user.role != "admin" and user.id != original.customer_id:
        raise HTTPException(status_code=403, detail="Only the customer can priority-rebook this viewing")
    if not original.priority_rebook_eligible:
        raise HTTPException(status_code=400, detail="This inspection is not eligible for priority rebooking")

    prop = session.get(Property, original.property_id)
    if not prop or prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="This listing is no longer available for viewings")

    host = session.get(User, payload.host_id)
    if not host or not host.is_active or host.is_suspended or host.role not in {"agent", "landlord"}:
        raise HTTPException(status_code=400, detail="Selected agent is unavailable")

    sched = to_utc_naive(payload.scheduled_at)
    if sched <= utc_now():
        raise HTTPException(status_code=400, detail="Priority rebook slot must be in the future")
    if _has_host_overlap(session, host.id, sched):
        raise HTTPException(status_code=409, detail="Selected priority slot is no longer available")

    new_item = Inspection(
        id=new_id(),
        property_id=original.property_id,
        customer_id=original.customer_id,
        host_id=host.id,
        scheduled_at=sched,
        mode=payload.mode,
        status="confirmed",
        notes=payload.notes.strip() or "Priority rebooked viewing",
        priority_rebook_of_id=original.id,
    )
    original.priority_rebook_eligible = False
    original.status = "rebooked"
    session.add(original)
    session.add(new_item)

    notify_user(
        session,
        user=host,
        category="rebook",
        title="Priority viewing assigned",
        body=f"A customer priority-rebooked a viewing for {prop.title}.",
        target_route="/studio/deals",
        send_push=True,
        send_email=True,
        metadata={"inspection_id": new_item.id},
    )
    session.commit()
    session.refresh(new_item)
    return hydrate_inspections(session, [new_item])[0]
