from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, or_, select

from ..database import get_session
from ..models.deal import Inspection
from ..models.ops import AgentCancellationLog, OpsReviewCase, OpsSettings
from ..models.property import Property
from ..models.user import User
from ..rbac import get_current_user, require_permission
from ..schemas.deal import (
    InspectionCancelOrNoShowRequest,
    InspectionCreate,
    InspectionRead,
    InspectionUpdate,
    PriorityRebookRequest,
    PrioritySlotOption,
)
from ..security import new_id, to_utc_naive, utc_now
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
    window_start = scheduled_at - timedelta(minutes=59)
    window_end = scheduled_at + timedelta(minutes=59)
    stmt = select(Inspection).where(
        Inspection.host_id == host_id,
        Inspection.status.in_(["requested", "confirmed"]),
        Inspection.scheduled_at >= window_start,
        Inspection.scheduled_at <= window_end,
    )
    if exclude_id:
        stmt = stmt.where(Inspection.id != exclude_id)
    return session.exec(stmt).first() is not None


def _get_or_create_ops_settings(session: Session) -> OpsSettings:
    cfg = session.get(OpsSettings, "default")
    if not cfg:
        cfg = OpsSettings(id="default")
        session.add(cfg)
        session.flush()
    return cfg


def _check_cancellation_pattern(session: Session, agent: User) -> Optional[OpsReviewCase]:
    cfg = _get_or_create_ops_settings(session)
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


@router.post("", response_model=InspectionRead, status_code=201)
def book_inspection(
    payload: InspectionCreate,
    user: User = Depends(require_permission("inspections.book")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, payload.property_id)
    if not prop or prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="Inspections can only be booked for published or reserved properties")

    sched = to_utc_naive(payload.scheduled_at)
    if sched <= utc_now():
        raise HTTPException(status_code=400, detail="Inspection date and time must be in the future")

    host_id = prop.agent_id or prop.landlord_id or prop.created_by_id
    if host_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot book an inspection on your own listing")

    host = session.get(User, host_id)
    if not host or not host.is_active or host.is_suspended:
        raise HTTPException(status_code=400, detail="The listing representative is currently unavailable")

    if _has_host_overlap(session, host_id, sched):
        raise HTTPException(
            status_code=409,
            detail="This representative already has a viewing booked near that time. Please pick another slot.",
        )

    dup_customer = session.exec(
        select(Inspection).where(
            Inspection.property_id == prop.id,
            Inspection.customer_id == user.id,
            Inspection.status.in_(["requested", "confirmed"]),
            Inspection.scheduled_at >= sched - timedelta(minutes=59),
            Inspection.scheduled_at <= sched + timedelta(minutes=59),
        )
    ).first()
    if dup_customer:
        raise HTTPException(status_code=409, detail="You already have an active viewing scheduled for this time")

    item = Inspection(
        id=new_id(),
        property_id=prop.id,
        customer_id=user.id,
        host_id=host_id,
        scheduled_at=sched,
        mode=payload.mode,
        status="requested",
        notes=payload.notes.strip(),
    )
    session.add(item)
    notify_user(
        session,
        user=host,
        category="inspection",
        title="New viewing request",
        body=f"{user.name} requested a {payload.mode.replace('_', ' ')} viewing for {prop.title}.",
        target_route="/studio/deals",
        send_push=True,
        send_email=False,
        metadata={"inspection_id": item.id, "property_id": prop.id},
    )
    session.commit()
    session.refresh(item)
    return hydrate_inspections(session, [item])[0]


@router.get("", response_model=List[InspectionRead])
def list_inspections(
    status: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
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

    prop = session.get(Property, item.property_id)
    is_partner_owner = prop is not None and user.id in {prop.landlord_id, prop.agent_id}
    if user.role != "admin" and user.id not in {item.customer_id, item.host_id} and not is_partner_owner:
        raise HTTPException(status_code=403, detail="Not authorized to update this inspection")

    is_customer_only = user.id == item.customer_id and user.role != "admin"
    if is_customer_only and payload.status != "cancelled":
        raise HTTPException(status_code=403, detail="Only the host or admin can confirm or complete an inspection")

    if not is_customer_only and user.role != "admin" and payload.status == "cancelled":
        raise HTTPException(
            status_code=400,
            detail="Hosts must use /cancel-or-noshow to cancel or log a no-show",
        )

    allowed_transitions = {
        "requested": {"confirmed", "cancelled"},
        "confirmed": {"completed", "cancelled"},
    }
    if payload.status not in allowed_transitions.get(item.status, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot transition inspection from '{item.status}' to '{payload.status}'",
        )

    item.status = payload.status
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
    if user.role != "admin" and user.id not in {item.customer_id, item.host_id}:
        raise HTTPException(status_code=403, detail="Not authorized to update this inspection")
    if item.status not in {"requested", "confirmed"}:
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
        if item.status != "confirmed":
            raise HTTPException(status_code=400, detail="Only confirmed viewings can be reported as a no-show")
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
