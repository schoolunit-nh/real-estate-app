from datetime import datetime, timedelta
import hashlib
import json
from typing import Any, Dict, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from ..models.deal import Inspection
from ..models.ops import OpsSettings
from ..models.payment import Payment, PaystackWebhookEvent
from ..models.property import Property
from ..models.user import User
from ..security import format_utc_iso, new_id, to_utc_naive, utc_now
from .notifications import notify_user
from .paystack import SALE_PROMOTION_TIERS, PaystackService

# Statuses that hold a host/property slot (expired, declined, cancelled, completed, no_show, rebooked do not).
ACTIVE_SLOT_STATUSES = (
    "pending_advertiser",
    "reschedule_proposed",
    "requested",
    "awaiting_payment",
    "payment_failed",
    "paid",
    "confirmed",
)
PAYABLE_STATUSES = ("awaiting_payment", "payment_failed")
CONFIRMED_VIEWING_STATUSES = ("paid", "confirmed")
CANCELLABLE_STATUSES = (
    "pending_advertiser",
    "reschedule_proposed",
    "requested",
    "awaiting_payment",
    "payment_failed",
    "paid",
    "confirmed",
)


def get_or_create_ops_settings(session: Session) -> OpsSettings:
    cfg = session.get(OpsSettings, "default")
    if not cfg:
        cfg = OpsSettings(id="default")
        session.add(cfg)
        session.flush()
    return cfg


def compute_response_deadline(now: datetime, scheduled_at: datetime, hours: int) -> datetime:
    sched = to_utc_naive(scheduled_at)
    return min(now + timedelta(hours=max(int(hours or 24), 1)), sched)


def compute_payment_deadline(now: datetime, scheduled_at: datetime, hours: int) -> datetime:
    sched = to_utc_naive(scheduled_at)
    return min(now + timedelta(hours=max(int(hours or 24), 1)), sched)


def build_fee_snapshot(
    prop: Property,
    cfg: OpsSettings,
    now: datetime,
) -> Tuple[int, int, int, Dict[str, Any]]:
    inspection_fee = max(int(getattr(prop, "inspection_fee_ngn", 0) or 0), 0)
    platform_fee = (
        max(int(getattr(cfg, "booking_platform_fee_ngn", 0) or 0), 0)
        if inspection_fee > 0
        else 0
    )
    total_fee = inspection_fee + platform_fee
    snapshot: Dict[str, Any] = {
        "currency": "NGN",
        "inspection_fee_ngn": inspection_fee,
        "platform_fee_ngn": platform_fee,
        "total_fee_ngn": total_fee,
        "captured_at": format_utc_iso(now),
    }
    return inspection_fee, platform_fee, total_fee, snapshot


def sync_inspection_expiration(
    session: Session,
    item: Inspection,
    now: Optional[datetime] = None,
) -> bool:
    """Transition an overdue booking to 'expired' if its response or payment deadline has elapsed."""
    current = now or utc_now()

    if item.status in {"pending_advertiser", "requested"} and item.response_deadline is not None:
        if to_utc_naive(item.response_deadline) <= current:
            item.status = "expired"
            item.expired_at = current
            item.expired_reason = "advertiser_timeout"
            item.updated_at = current
            session.add(item)

            customer = session.get(User, item.customer_id)
            prop = session.get(Property, item.property_id)
            if customer:
                notify_user(
                    session,
                    user=customer,
                    category="inspection",
                    title="Viewing request expired",
                    body=(
                        f"The advertiser did not respond within 24 hours for "
                        f"{prop.title if prop else 'this property'}. You can request another slot anytime."
                    ),
                    target_route="/account",
                    send_push=True,
                    send_email=False,
                    metadata={"inspection_id": item.id, "property_id": item.property_id},
                )
            return True

    if item.status in {"awaiting_payment", "payment_failed"} and item.payment_deadline is not None:
        if to_utc_naive(item.payment_deadline) <= current:
            item.status = "expired"
            item.expired_at = current
            item.expired_reason = "payment_timeout"
            item.updated_at = current
            session.add(item)

            customer = session.get(User, item.customer_id)
            host = session.get(User, item.host_id)
            prop = session.get(Property, item.property_id)
            prop_title = prop.title if prop else "this property"
            if customer:
                notify_user(
                    session,
                    user=customer,
                    category="inspection",
                    title="Booking payment window expired",
                    body=(
                        f"Your payment deadline for {prop_title} elapsed before payment completed. "
                        f"The slot has been released so you can request another time."
                    ),
                    target_route="/account",
                    send_push=True,
                    send_email=False,
                    metadata={"inspection_id": item.id, "property_id": item.property_id},
                )
            if host and host.id != item.customer_id:
                notify_user(
                    session,
                    user=host,
                    category="inspection",
                    title="Unpaid viewing booking expired",
                    body=f"The renter did not complete payment in time for {prop_title}. The slot is open again.",
                    target_route="/studio/deals",
                    send_push=True,
                    send_email=False,
                    metadata={"inspection_id": item.id, "property_id": item.property_id},
                )
            return True

    return False


def expire_overdue_inspections(
    session: Session,
    now: Optional[datetime] = None,
    *,
    host_id: Optional[str] = None,
    customer_id: Optional[str] = None,
    property_id: Optional[str] = None,
    commit: bool = False,
) -> int:
    current = now or utc_now()
    stmt = select(Inspection).where(
        Inspection.status.in_(["pending_advertiser", "requested", "awaiting_payment", "payment_failed"])
    )
    if host_id:
        stmt = stmt.where(Inspection.host_id == host_id)
    if customer_id:
        stmt = stmt.where(Inspection.customer_id == customer_id)
    if property_id:
        stmt = stmt.where(Inspection.property_id == property_id)

    rows = session.exec(stmt).all()
    expired_count = 0
    for row in rows:
        if sync_inspection_expiration(session, row, current):
            expired_count += 1
    if commit and expired_count > 0:
        session.commit()
    return expired_count


def accept_inspection_booking(
    session: Session,
    *,
    item: Inspection,
    actor: User,
    notes: Optional[str] = None,
) -> Inspection:
    now = utc_now()
    if sync_inspection_expiration(session, item, now):
        session.commit()
        raise HTTPException(
            status_code=400,
            detail="This booking request expired before a response was received.",
        )

    if item.status not in {"pending_advertiser", "reschedule_proposed", "requested"}:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot accept booking from '{item.status}' status",
        )

    if to_utc_naive(item.scheduled_at) <= now:
        item.status = "expired"
        item.expired_at = now
        item.expired_reason = "advertiser_timeout"
        item.updated_at = now
        session.add(item)
        session.commit()
        raise HTTPException(status_code=400, detail="The requested viewing time has already passed")

    if notes is not None:
        item.notes = notes.strip()
    item.accepted_at = now
    item.updated_at = now

    customer = session.get(User, item.customer_id)
    prop = session.get(Property, item.property_id)
    prop_title = prop.title if prop else "your selected property"

    if int(item.total_fee_ngn or 0) > 0:
        cfg = get_or_create_ops_settings(session)
        deadline = compute_payment_deadline(now, item.scheduled_at, cfg.booking_payment_window_hours)
        item.status = "awaiting_payment"
        item.payment_deadline = deadline
        if customer:
            notify_user(
                session,
                user=customer,
                category="inspection",
                title="Viewing accepted — payment required",
                body=(
                    f"Your viewing request for {prop_title} was accepted by {actor.name}. "
                    f"Pay ₦{item.total_fee_ngn:,} before {deadline.strftime('%d %b %Y, %H:%M UTC')} to lock the slot."
                ),
                target_route="/account",
                send_push=True,
                send_email=True,
                metadata={
                    "inspection_id": item.id,
                    "property_id": item.property_id,
                    "total_fee_ngn": item.total_fee_ngn,
                },
            )
    else:
        item.status = "confirmed"
        if customer:
            notify_user(
                session,
                user=customer,
                category="inspection",
                title="Viewing confirmed",
                body=f"Your free viewing for {prop_title} has been confirmed by {actor.name}.",
                target_route="/account",
                send_push=True,
                send_email=False,
                metadata={"inspection_id": item.id, "property_id": item.property_id},
            )

    session.add(item)
    return item


def decline_inspection_booking(
    session: Session,
    *,
    item: Inspection,
    actor: User,
    reason: str = "",
) -> Inspection:
    now = utc_now()
    if sync_inspection_expiration(session, item, now):
        session.commit()
        raise HTTPException(status_code=400, detail="This booking request has already expired.")

    if item.status not in {"pending_advertiser", "requested"}:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot decline booking in '{item.status}' status",
        )

    clean_reason = reason.strip()
    item.status = "declined"
    item.declined_at = now
    item.decline_reason = clean_reason
    item.updated_at = now
    session.add(item)

    customer = session.get(User, item.customer_id)
    prop = session.get(Property, item.property_id)
    prop_title = prop.title if prop else "this property"
    if customer:
        reason_suffix = f" Reason: {clean_reason}" if clean_reason else ""
        notify_user(
            session,
            user=customer,
            category="inspection",
            title="Viewing request declined",
            body=f"{actor.name} could not accommodate your requested slot for {prop_title}.{reason_suffix} You can request another time.",
            target_route="/account",
            send_push=True,
            send_email=False,
            metadata={"inspection_id": item.id, "property_id": item.property_id},
        )
    return item


def initialize_booking_payment(
    session: Session,
    *,
    booking: Inspection,
    renter: User,
    callback_url: Optional[str] = None,
    paystack: Optional[PaystackService] = None,
) -> Tuple[Payment, Inspection]:
    now = utc_now()
    if sync_inspection_expiration(session, booking, now):
        session.commit()
        raise HTTPException(
            status_code=400,
            detail="The payment deadline for this booking has passed. Please request a new viewing slot.",
        )

    if booking.status not in PAYABLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Booking in '{booking.status}' status cannot be paid.",
        )
    if int(booking.total_fee_ngn or 0) <= 0:
        raise HTTPException(status_code=400, detail="This viewing has no payable fee.")
    if booking.payment_deadline is not None and to_utc_naive(booking.payment_deadline) <= now:
        sync_inspection_expiration(session, booking, now)
        session.commit()
        raise HTTPException(
            status_code=400,
            detail="The payment deadline for this booking has passed. Please request a new viewing slot.",
        )

    # Reuse an active initialized payment attempt for the same booking & amount if available.
    if booking.payment_id:
        existing = session.get(Payment, booking.payment_id)
        if (
            existing
            and existing.status == "initialized"
            and existing.amount_ngn == booking.total_fee_ngn
            and existing.authorization_url
        ):
            if booking.status != "awaiting_payment":
                booking.status = "awaiting_payment"
                booking.updated_at = now
                session.add(booking)
                session.commit()
                session.refresh(booking)
            return existing, booking

    reference = f"JJR-BK-{new_id()[:12].upper()}"
    svc = paystack or PaystackService()
    data = svc.initialize_transaction(
        email=renter.email,
        amount_ngn=booking.total_fee_ngn,
        reference=reference,
        callback_url=callback_url,
        metadata={
            "purpose": "inspection_booking",
            "booking_id": booking.id,
            "property_id": booking.property_id,
            "payer_id": renter.id,
        },
    )

    payment = Payment(
        id=new_id(),
        provider="paystack",
        purpose="inspection_booking",
        reference=reference,
        booking_id=booking.id,
        property_id=booking.property_id,
        payer_id=renter.id,
        amount_ngn=booking.total_fee_ngn,
        amount_kobo=int(booking.total_fee_ngn) * 100,
        currency=booking.fee_currency or "NGN",
        authorization_url=data.get("authorization_url") or "",
        access_code=data.get("access_code"),
        status="initialized",
        metadata_json={
            "booking_id": booking.id,
            "property_id": booking.property_id,
            "fee_snapshot": booking.fee_snapshot_json or {},
        },
        created_at=now,
        updated_at=now,
    )
    session.add(payment)
    session.flush()

    booking.payment_id = payment.id
    booking.payment_reference = payment.reference
    booking.status = "awaiting_payment"
    booking.updated_at = now
    session.add(booking)
    session.commit()
    session.refresh(payment)
    session.refresh(booking)
    return payment, booking


def _parse_paystack_datetime(value: Any) -> Optional[datetime]:
    if not value or not isinstance(value, str):
        return None
    cleaned = value.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(cleaned)
        return to_utc_naive(parsed)
    except ValueError:
        return None


def _notify_admins_reconciliation(
    session: Session,
    *,
    payment: Payment,
    booking: Optional[Inspection],
    reason: str,
) -> None:
    admins = session.exec(
        select(User).where(User.role == "admin", User.is_active == True)  # noqa: E712
    ).all()
    for admin in admins:
        notify_user(
            session,
            user=admin,
            category="payment_reconciliation",
            title="Booking payment flagged for reconciliation",
            body=f"Ref {payment.reference} (₦{payment.amount_ngn:,}): {reason}",
            target_route="/admin/ops?tab=reconciliation",
            send_push=True,
            send_email=True,
            metadata={
                "payment_id": payment.id,
                "booking_id": booking.id if booking else payment.booking_id,
                "reference": payment.reference,
            },
        )


def _activate_sale_promotion_from_payment(
    session: Session,
    *,
    prop: Property,
    tier: str,
    reference: str,
    now: datetime,
) -> Property:
    tier_cfg = SALE_PROMOTION_TIERS.get(tier) or SALE_PROMOTION_TIERS["featured_sale"]
    resolved_tier = tier if tier in SALE_PROMOTION_TIERS else "featured_sale"
    prop.listing_tier = resolved_tier
    prop.tier_payment_status = "paid"
    prop.tier_amount_ngn = tier_cfg["amount_ngn"]
    prop.tier_payment_reference = reference
    prop.is_featured = True
    prop.featured_until = now + timedelta(days=int(tier_cfg["duration_days"]))
    prop.updated_at = now
    session.add(prop)

    owner = session.get(User, prop.created_by_id)
    if owner:
        notify_user(
            session,
            user=owner,
            category="payment_promotion",
            title=f"{tier_cfg['label']} activated!",
            body=f"{prop.title} is now promoted for {tier_cfg['duration_days']} days.",
            target_route="/studio/properties",
            metadata={"property_id": prop.id, "reference": reference},
        )
    return prop


def _build_verify_result(
    payment: Payment,
    *,
    booking: Optional[Inspection] = None,
    prop: Optional[Property] = None,
    already_applied: bool = False,
) -> Dict[str, Any]:
    if payment.purpose == "listing_promotion":
        return {
            "status": "paid" if payment.status == "succeeded" else payment.status,
            "purpose": payment.purpose,
            "payment_id": payment.id,
            "reference": payment.reference,
            "amount_ngn": payment.amount_ngn,
            "property_id": prop.id if prop else payment.property_id,
            "listing_tier": prop.listing_tier if prop else None,
            "featured_until": prop.featured_until if prop else None,
            "reconciliation_status": payment.reconciliation_status,
            "reconciliation_reason": payment.reconciliation_reason,
            "already_applied": already_applied,
        }
    return {
        "status": "paid" if payment.status == "succeeded" else payment.status,
        "purpose": payment.purpose,
        "payment_id": payment.id,
        "reference": payment.reference,
        "amount_ngn": payment.amount_ngn,
        "booking_id": booking.id if booking else payment.booking_id,
        "booking_status": booking.status if booking else None,
        "property_id": booking.property_id if booking else payment.property_id,
        "reconciliation_status": payment.reconciliation_status,
        "reconciliation_reason": payment.reconciliation_reason,
        "needs_reconciliation": booking.needs_reconciliation if booking else False,
        "already_applied": already_applied,
    }


def process_paystack_verification(
    session: Session,
    *,
    reference: str,
    paystack: Optional[PaystackService] = None,
    source: str = "verify_endpoint",
) -> Dict[str, Any]:
    """Verify a Paystack reference with Paystack API and apply the domain transition at most once."""
    now = utc_now()
    payment = session.exec(select(Payment).where(Payment.reference == reference)).first()

    # Fallback for legacy Property promotions initialized before the Payment table existed.
    if not payment:
        legacy_prop = session.exec(
            select(Property).where(Property.tier_payment_reference == reference)
        ).first()
        if not legacy_prop:
            raise HTTPException(status_code=404, detail="Payment reference not found")

        if legacy_prop.tier_payment_status == "paid":
            return {
                "status": "paid",
                "purpose": "listing_promotion",
                "reference": reference,
                "property_id": legacy_prop.id,
                "listing_tier": legacy_prop.listing_tier,
                "featured_until": legacy_prop.featured_until,
                "reconciliation_status": "none",
                "already_applied": True,
            }

        svc = paystack or PaystackService()
        verified = svc.verify_transaction(reference)
        v_status = str(verified.get("status") or "").lower()
        if v_status != "success":
            legacy_prop.tier_payment_status = "failed"
            legacy_prop.updated_at = now
            session.add(legacy_prop)
            session.commit()
            return {
                "status": "failed",
                "purpose": "listing_promotion",
                "reference": reference,
                "property_id": legacy_prop.id,
                "reconciliation_status": "none",
                "already_applied": False,
                "gateway_status": v_status or "failed",
            }
        tier = (verified.get("metadata") or {}).get("tier") or legacy_prop.listing_tier
        updated = _activate_sale_promotion_from_payment(
            session, prop=legacy_prop, tier=tier, reference=reference, now=now
        )
        session.commit()
        session.refresh(updated)
        return {
            "status": "paid",
            "purpose": "listing_promotion",
            "reference": reference,
            "property_id": updated.id,
            "listing_tier": updated.listing_tier,
            "featured_until": updated.featured_until,
            "reconciliation_status": "none",
            "already_applied": False,
        }

    booking = session.get(Inspection, payment.booking_id) if payment.booking_id else None
    prop = session.get(Property, payment.property_id) if payment.property_id else None

    # Idempotency fast-path: once transition_applied_at is set, never re-apply or re-notify.
    if payment.transition_applied_at is not None:
        return _build_verify_result(payment, booking=booking, prop=prop, already_applied=True)

    svc = paystack or PaystackService()
    verified = svc.verify_transaction(reference)
    v_status = str(verified.get("status") or "").lower()
    v_ref = str(verified.get("reference") or reference)
    v_amount = int(verified.get("amount") or 0)
    v_currency = str(verified.get("currency") or "NGN").upper()
    v_txn_id = str(verified.get("id")) if verified.get("id") is not None else None
    v_paid_at = _parse_paystack_datetime(verified.get("paid_at") or verified.get("transaction_date"))
    v_channel = verified.get("channel")
    v_gateway = str(verified.get("gateway_response") or "")

    was_terminal_failure = payment.status in {"failed", "abandoned"}

    if v_txn_id:
        colliding = session.exec(
            select(Payment).where(
                Payment.provider_transaction_id == v_txn_id,
                Payment.id != payment.id,
            )
        ).first()
        if not colliding:
            payment.provider_transaction_id = v_txn_id

    payment.verified_at = now
    payment.channel = str(v_channel) if v_channel else payment.channel
    payment.gateway_response = v_gateway
    payment.provider_payload_json = verified
    payment.updated_at = now

    # Branch A: Sale listing promotion
    if payment.purpose == "listing_promotion":
        if v_status != "success":
            payment.status = "abandoned" if v_status == "abandoned" else "failed"
            if prop and prop.tier_payment_status != "paid":
                prop.tier_payment_status = "failed"
                prop.updated_at = now
                session.add(prop)
            session.add(payment)
            session.commit()
            return _build_verify_result(payment, prop=prop, already_applied=False)

        if v_ref != payment.reference or v_amount != payment.amount_kobo or v_currency != payment.currency.upper():
            payment.status = "paid_late"
            payment.paid_at = v_paid_at or now
            payment.reconciliation_status = "flagged"
            payment.reconciliation_reason = (
                f"Paystack amount/currency mismatch (expected {payment.amount_kobo} {payment.currency}, "
                f"got {v_amount} {v_currency})."
            )
            payment.transition_applied_at = now
            session.add(payment)
            _notify_admins_reconciliation(
                session, payment=payment, booking=None, reason=payment.reconciliation_reason
            )
            session.commit()
            return _build_verify_result(payment, prop=prop, already_applied=False)

        payment.status = "succeeded"
        payment.paid_at = v_paid_at or now
        payment.transition_applied_at = now
        session.add(payment)
        if prop:
            tier = (verified.get("metadata") or {}).get("tier") or prop.listing_tier
            _activate_sale_promotion_from_payment(
                session, prop=prop, tier=tier, reference=payment.reference, now=now
            )
        session.commit()
        if prop:
            session.refresh(prop)
        return _build_verify_result(payment, prop=prop, already_applied=False)

    # Branch B: Inspection booking payment
    if booking:
        sync_inspection_expiration(session, booking, now)

    if v_status != "success":
        payment.status = "abandoned" if v_status == "abandoned" else "failed"
        session.add(payment)
        if (
            not was_terminal_failure
            and booking
            and booking.status == "awaiting_payment"
            and booking.payment_id == payment.id
        ):
            booking.status = "payment_failed"
            booking.updated_at = now
            session.add(booking)
            renter = session.get(User, booking.customer_id)
            if renter:
                notify_user(
                    session,
                    user=renter,
                    category="payment",
                    title="Viewing payment unsuccessful",
                    body=(
                        f"Your Paystack payment ({payment.reference}) did not complete. "
                        f"Retry before your payment deadline to confirm {prop.title if prop else 'the viewing'}."
                    ),
                    target_route="/account",
                    send_push=True,
                    send_email=False,
                    metadata={"inspection_id": booking.id, "reference": payment.reference},
                )
        session.commit()
        return _build_verify_result(payment, booking=booking, prop=prop, already_applied=False)

    # Verified Paystack success: validate against booking deadline, status, and fee snapshot.
    anomaly_reason: Optional[str] = None
    is_duplicate_for_paid_booking = False
    if not booking:
        anomaly_reason = "Verified Paystack payment has no matching booking record."
    elif v_ref != payment.reference or v_amount != payment.amount_kobo or v_currency != payment.currency.upper():
        anomaly_reason = (
            f"Verified amount/currency mismatch (expected {payment.amount_kobo} {payment.currency}, "
            f"got {v_amount} {v_currency})."
        )
    elif booking.status in {"paid", "completed"} and booking.payment_id != payment.id:
        is_duplicate_for_paid_booking = True
        anomaly_reason = (
            f"Duplicate verified payment received for booking already in '{booking.status}' status."
        )
    elif booking.status not in PAYABLE_STATUSES:
        anomaly_reason = (
            f"Payment settled when booking was already '{booking.status}'"
            + (f" ({booking.expired_reason})" if booking.expired_reason else "")
            + "."
        )
    elif booking.payment_deadline is not None and now > to_utc_naive(booking.payment_deadline):
        booking.status = "expired"
        booking.expired_at = booking.expired_at or now
        booking.expired_reason = booking.expired_reason or "payment_timeout"
        anomaly_reason = "Payment arrived after the booking's payment deadline."

    if anomaly_reason is not None:
        payment.status = "succeeded" if is_duplicate_for_paid_booking else "paid_late"
        payment.paid_at = v_paid_at or now
        payment.reconciliation_status = "flagged"
        payment.reconciliation_reason = f"[{source}] {anomaly_reason}"
        payment.transition_applied_at = now
        session.add(payment)

        if booking:
            booking.needs_reconciliation = True
            booking.updated_at = now
            session.add(booking)
            renter = session.get(User, booking.customer_id)
            if renter:
                notify_user(
                    session,
                    user=renter,
                    category="payment_reconciliation",
                    title="Payment received after deadline — under review",
                    body=(
                        f"We recorded your payment ({payment.reference}, ₦{payment.amount_ngn:,}) for "
                        f"{prop.title if prop else 'your viewing'}, but the booking window had closed. "
                        f"Our team has flagged it for reconciliation or refund."
                    ),
                    target_route="/account",
                    send_push=True,
                    send_email=True,
                    metadata={
                        "inspection_id": booking.id,
                        "payment_id": payment.id,
                        "reference": payment.reference,
                    },
                )

        _notify_admins_reconciliation(
            session, payment=payment, booking=booking, reason=anomaly_reason
        )
        session.commit()
        return _build_verify_result(payment, booking=booking, prop=prop, already_applied=False)

    # Happy path: on-time, amount-verified Paystack payment for an awaiting/retryable booking.
    assert booking is not None
    settled_at = v_paid_at or now
    payment.status = "succeeded"
    payment.paid_at = settled_at
    payment.transition_applied_at = now
    session.add(payment)

    booking.status = "paid"
    booking.paid_at = settled_at
    booking.payment_id = payment.id
    booking.payment_reference = payment.reference
    booking.updated_at = now
    session.add(booking)

    renter = session.get(User, booking.customer_id)
    host = session.get(User, booking.host_id)
    prop_title = prop.title if prop else "your selected property"
    if renter:
        notify_user(
            session,
            user=renter,
            category="inspection",
            title="Viewing booking paid & confirmed",
            body=(
                f"Payment of ₦{payment.amount_ngn:,} ({payment.reference}) is confirmed for "
                f"{prop_title}."
            ),
            target_route="/account",
            send_push=True,
            send_email=True,
            metadata={
                "inspection_id": booking.id,
                "payment_id": payment.id,
                "reference": payment.reference,
            },
        )
    if host and host.id != booking.customer_id:
        notify_user(
            session,
            user=host,
            category="inspection",
            title="Viewing fee paid — slot confirmed",
            body=(
                f"{renter.name if renter else 'The renter'} completed payment ({payment.reference}) "
                f"for {prop_title}."
            ),
            target_route="/studio/deals",
            send_push=True,
            send_email=True,
            metadata={
                "inspection_id": booking.id,
                "payment_id": payment.id,
                "reference": payment.reference,
            },
        )

    session.commit()
    return _build_verify_result(payment, booking=booking, prop=prop, already_applied=False)


def handle_paystack_webhook(
    session: Session,
    *,
    raw_body: bytes,
    signature: Optional[str],
    paystack: Optional[PaystackService] = None,
) -> Dict[str, Any]:
    """Verify webhook signature, enforce unique event deduplication, and process Paystack callbacks."""
    svc = paystack or PaystackService()
    if not svc.verify_webhook_signature(raw_body, signature):
        raise HTTPException(status_code=401, detail="Invalid Paystack signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Malformed webhook JSON payload") from exc

    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Invalid webhook payload")

    event_type = str(payload.get("event") or "").strip()
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}
    reference = str(data.get("reference") or "").strip()
    provider_event_id = str(data.get("id")) if data.get("id") is not None else None
    payload_hash = hashlib.sha256(raw_body).hexdigest()[:16]

    if event_type in {"charge.success", "charge.failed"} and reference:
        dedupe_key = f"{event_type}:{reference}"
    else:
        dedupe_key = f"{event_type}:{reference}:{provider_event_id or payload_hash}"

    now = utc_now()
    webhook_event = PaystackWebhookEvent(
        id=new_id(),
        provider="paystack",
        event_type=event_type or "unknown",
        provider_event_id=provider_event_id,
        reference=reference,
        dedupe_key=dedupe_key,
        processing_status="received",
        payload_json=payload,
        received_at=now,
    )

    try:
        with session.begin_nested():
            session.add(webhook_event)
            session.flush()
    except IntegrityError:
        existing = session.exec(
            select(PaystackWebhookEvent).where(PaystackWebhookEvent.dedupe_key == dedupe_key)
        ).first()
        if existing and existing.processing_status in {
            "processed",
            "flagged_reconciliation",
            "ignored",
        }:
            return {
                "received": True,
                "duplicate": True,
                "event_type": event_type,
                "reference": reference,
            }
        if existing:
            webhook_event = existing
            webhook_event.processing_status = "received"
        else:
            return {
                "received": True,
                "duplicate": True,
                "event_type": event_type,
                "reference": reference,
            }

    if event_type not in {"charge.success", "charge.failed"} or not reference:
        webhook_event.processing_status = "ignored"
        webhook_event.processing_note = "Unsupported event type or missing reference"
        webhook_event.processed_at = utc_now()
        session.add(webhook_event)
        session.commit()
        return {"received": True, "ignored": True, "event_type": event_type}

    payment_row = session.exec(select(Payment).where(Payment.reference == reference)).first()
    legacy_prop = (
        None
        if payment_row
        else session.exec(select(Property).where(Property.tier_payment_reference == reference)).first()
    )
    if not payment_row and not legacy_prop:
        webhook_event.processing_status = "ignored"
        webhook_event.processing_note = "Reference does not match any known payment"
        webhook_event.processed_at = utc_now()
        session.add(webhook_event)
        session.commit()
        return {"received": True, "ignored": True, "reference": reference}

    try:
        result = process_paystack_verification(
            session,
            reference=reference,
            paystack=svc,
            source=f"webhook:{event_type}",
        )
    except Exception as exc:
        webhook_event.processing_status = "error"
        webhook_event.processing_note = str(exc)[:400]
        session.add(webhook_event)
        session.commit()
        raise

    if payment_row:
        webhook_event.payment_id = payment_row.id
    elif result.get("payment_id"):
        webhook_event.payment_id = result["payment_id"]

    webhook_event.processed_at = utc_now()
    if result.get("reconciliation_status") == "flagged":
        webhook_event.processing_status = "flagged_reconciliation"
        webhook_event.processing_note = str(result.get("reconciliation_reason") or "Flagged")[:400]
    else:
        webhook_event.processing_status = "processed"
        webhook_event.processing_note = str(result.get("status") or "processed")[:400]
    session.add(webhook_event)
    session.commit()

    return {
        "received": True,
        "duplicate": bool(result.get("already_applied")),
        "status": result.get("status"),
        "reconciliation_status": result.get("reconciliation_status", "none"),
    }
