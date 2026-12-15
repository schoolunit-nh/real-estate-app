from datetime import timedelta
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from sqlmodel import Session, SQLModel, select

from ..database import get_session
from ..models.deal import Inspection
from ..models.payment import Payment
from ..models.property import Property
from ..models.user import User
from ..rbac import require_permission
from ..schemas.deal import ReconcilePaymentRequest, ReconciliationPaymentRead
from ..security import new_id, to_utc_naive, utc_now
from ..services.booking_payments import (
    ACTIVE_SLOT_STATUSES,
    expire_overdue_inspections,
    handle_paystack_webhook,
    process_paystack_verification,
)
from ..services.hydrators import (
    load_properties_map,
    load_users_map,
    to_property_tiny,
    to_user_summary,
)
from ..services.notifications import notify_user
from ..services.paystack import SALE_PROMOTION_TIERS, PaystackService
from ..services.property_pipeline import user_owns_or_linked

router = APIRouter(tags=["payments"])


class PromoteListingRequest(SQLModel):
    tier: Literal["featured_sale", "premium_sale"]
    callback_url: Optional[str] = None


class PromoteListingResponse(SQLModel):
    property_id: str
    tier: str
    amount_ngn: int
    reference: str
    authorization_url: str


@router.get("/api/payments/tiers")
def list_promotion_tiers():
    return {
        "free_tiers": [
            {
                "key": "free",
                "label": "Rental & Shortlet Listings",
                "amount_ngn": 0,
                "description": "All rental and shortlet advertisements are 100% free on JajaRent.com.",
            },
            {
                "key": "basic_sale",
                "label": "Basic Sale Listing",
                "amount_ngn": 0,
                "description": "Standard property-for-sale and land advertisements are free.",
            },
        ],
        "paid_sale_tiers": [
            {"key": key, **cfg} for key, cfg in SALE_PROMOTION_TIERS.items()
        ],
    }


@router.post("/api/properties/{property_id}/promote", response_model=PromoteListingResponse)
def initialize_sale_promotion(
    property_id: str,
    payload: PromoteListingRequest,
    user: User = Depends(require_permission("properties.edit_own")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if not user_owns_or_linked(user, prop):
        raise HTTPException(status_code=403, detail="You cannot promote this property")
    if prop.listing_type in {"rent", "shortlet"}:
        raise HTTPException(
            status_code=400,
            detail="Rental and shortlet advertisements are free and do not require paid promotion.",
        )

    tier_cfg = SALE_PROMOTION_TIERS[payload.tier]
    reference = f"JJR-{new_id()[:14].upper()}"

    paystack = PaystackService()
    data = paystack.initialize_transaction(
        email=user.email,
        amount_ngn=tier_cfg["amount_ngn"],
        reference=reference,
        callback_url=payload.callback_url,
        metadata={
            "purpose": "listing_promotion",
            "property_id": prop.id,
            "user_id": user.id,
            "tier": payload.tier,
        },
    )

    now = utc_now()
    payment = Payment(
        id=new_id(),
        provider="paystack",
        purpose="listing_promotion",
        reference=reference,
        property_id=prop.id,
        payer_id=user.id,
        amount_ngn=tier_cfg["amount_ngn"],
        amount_kobo=int(tier_cfg["amount_ngn"]) * 100,
        currency="NGN",
        authorization_url=data.get("authorization_url") or "",
        access_code=data.get("access_code"),
        status="initialized",
        metadata_json={
            "property_id": prop.id,
            "user_id": user.id,
            "tier": payload.tier,
        },
        created_at=now,
        updated_at=now,
    )
    session.add(payment)

    prop.listing_tier = payload.tier
    prop.tier_payment_status = "pending_payment"
    prop.tier_amount_ngn = tier_cfg["amount_ngn"]
    prop.tier_payment_reference = reference
    prop.updated_at = now
    session.add(prop)
    session.commit()

    return PromoteListingResponse(
        property_id=prop.id,
        tier=payload.tier,
        amount_ngn=tier_cfg["amount_ngn"],
        reference=reference,
        authorization_url=data.get("authorization_url", ""),
    )


@router.get("/api/payments/paystack/verify")
def verify_paystack_transaction(
    reference: str = Query(..., min_length=4),
    session: Session = Depends(get_session),
):
    result = process_paystack_verification(
        session,
        reference=reference,
        source="verify_endpoint",
    )
    if result.get("status") in {"failed", "abandoned"}:
        raise HTTPException(
            status_code=402,
            detail=f"Paystack transaction status is '{result.get('gateway_status') or result['status']}'",
        )
    return result


@router.post("/api/payments/paystack/webhook")
async def paystack_webhook(
    request: Request,
    x_paystack_signature: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    raw_body = await request.body()
    return handle_paystack_webhook(
        session,
        raw_body=raw_body,
        signature=x_paystack_signature,
    )


@router.get("/api/payments/reconciliation", response_model=List[ReconciliationPaymentRead])
def list_reconciliation_payments(
    status: Literal["flagged", "resolved", "all"] = "flagged",
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    stmt = select(Payment)
    if status == "flagged":
        stmt = stmt.where(Payment.reconciliation_status == "flagged")
    elif status == "resolved":
        stmt = stmt.where(
            Payment.reconciliation_status.in_(
                ["resolved_refunded", "resolved_honored", "resolved_dismissed"]
            )
        )
    else:
        stmt = stmt.where(Payment.reconciliation_status != "none")

    rows = session.exec(
        stmt.order_by(Payment.created_at.desc()).offset(offset).limit(limit)
    ).all()

    booking_ids = {p.booking_id for p in rows if p.booking_id}
    bookings_map = (
        {
            b.id: b
            for b in session.exec(select(Inspection).where(Inspection.id.in_(booking_ids))).all()
        }
        if booking_ids
        else {}
    )
    prop_ids = {p.property_id for p in rows if p.property_id} | {
        b.property_id for b in bookings_map.values()
    }
    props = load_properties_map(session, prop_ids)
    users = load_users_map(session, (p.payer_id for p in rows))

    result: List[ReconciliationPaymentRead] = []
    for p in rows:
        booking = bookings_map.get(p.booking_id) if p.booking_id else None
        prop = props.get(p.property_id or (booking.property_id if booking else ""))
        result.append(
            ReconciliationPaymentRead(
                id=p.id,
                provider=p.provider,
                purpose=p.purpose,
                reference=p.reference,
                provider_transaction_id=p.provider_transaction_id,
                amount_ngn=p.amount_ngn,
                currency=p.currency,
                status=p.status,
                channel=p.channel,
                gateway_response=p.gateway_response,
                authorization_url=p.authorization_url,
                verified_at=p.verified_at,
                paid_at=p.paid_at,
                reconciliation_status=p.reconciliation_status,
                reconciliation_reason=p.reconciliation_reason,
                reconciled_at=p.reconciled_at,
                reconciliation_notes=p.reconciliation_notes,
                created_at=p.created_at,
                booking_id=p.booking_id,
                property_id=p.property_id,
                payer_id=p.payer_id,
                property=to_property_tiny(prop),
                payer=to_user_summary(users.get(p.payer_id)),
                booking_status=booking.status if booking else None,
                booking_scheduled_at=booking.scheduled_at if booking else None,
                booking_payment_deadline=booking.payment_deadline if booking else None,
            )
        )
    return result


@router.post("/api/payments/{payment_id}/reconcile", response_model=ReconciliationPaymentRead)
def reconcile_payment(
    payment_id: str,
    payload: ReconcilePaymentRequest,
    admin: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    payment = session.get(Payment, payment_id)
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    if payment.reconciliation_status != "flagged":
        raise HTTPException(status_code=400, detail="Only flagged payments can be reconciled")

    now = utc_now()
    notes = payload.notes.strip()
    booking = session.get(Inspection, payment.booking_id) if payment.booking_id else None
    prop = session.get(Property, payment.property_id or (booking.property_id if booking else ""))
    payer = session.get(User, payment.payer_id)

    if payload.action == "refund_marked":
        payment.reconciliation_status = "resolved_refunded"
        payment.status = "refunded"
        if payer:
            notify_user(
                session,
                user=payer,
                category="payment_reconciliation",
                title="Late payment refund processed",
                body=(
                    f"Your payment ({payment.reference}, ₦{payment.amount_ngn:,}) has been marked for refund. "
                    + (f"Note: {notes}" if notes else "You can request a new viewing slot anytime.")
                ),
                target_route="/account",
                send_push=True,
                send_email=True,
                metadata={"payment_id": payment.id, "reference": payment.reference},
            )
    elif payload.action == "honor_booking":
        if not booking:
            raise HTTPException(status_code=400, detail="No booking is linked to this payment")
        if booking.status in {"paid", "completed"}:
            raise HTTPException(
                status_code=400,
                detail=f"Booking is already in '{booking.status}' status and cannot be honored again",
            )
        expire_overdue_inspections(session, now=now, host_id=booking.host_id)
        sched = to_utc_naive(booking.scheduled_at)
        overlap = session.exec(
            select(Inspection).where(
                Inspection.host_id == booking.host_id,
                Inspection.id != booking.id,
                Inspection.status.in_(ACTIVE_SLOT_STATUSES),
                Inspection.scheduled_at >= sched - timedelta(minutes=59),
                Inspection.scheduled_at <= sched + timedelta(minutes=59),
            )
        ).first()
        if overlap:
            raise HTTPException(
                status_code=409,
                detail="This viewing slot has already been claimed by another active booking.",
            )
        payment.reconciliation_status = "resolved_honored"
        payment.status = "succeeded"
        booking.status = "paid"
        booking.paid_at = payment.paid_at or now
        booking.payment_id = payment.id
        booking.payment_reference = payment.reference
        booking.updated_at = now
        session.add(booking)

        if payer:
            notify_user(
                session,
                user=payer,
                category="inspection",
                title="Viewing booking honored & confirmed",
                body=(
                    f"Ops honored your payment ({payment.reference}) and confirmed your viewing"
                    + (f" for {prop.title}." if prop else ".")
                ),
                target_route="/account",
                send_push=True,
                send_email=True,
                metadata={"inspection_id": booking.id, "payment_id": payment.id},
            )
        host = session.get(User, booking.host_id)
        if host and host.id != booking.customer_id:
            notify_user(
                session,
                user=host,
                category="inspection",
                title="Reconciled viewing booking confirmed",
                body=f"Ops honored payment ({payment.reference}) for {prop.title if prop else 'a viewing'}.",
                target_route="/studio/deals",
                send_push=True,
                send_email=False,
                metadata={"inspection_id": booking.id, "payment_id": payment.id},
            )
    else:
        payment.reconciliation_status = "resolved_dismissed"

    payment.reconciled_by_id = admin.id
    payment.reconciled_at = now
    payment.reconciliation_notes = notes
    payment.updated_at = now
    session.add(payment)

    if booking:
        other_flagged = session.exec(
            select(Payment).where(
                Payment.booking_id == booking.id,
                Payment.id != payment.id,
                Payment.reconciliation_status == "flagged",
            )
        ).first()
        booking.needs_reconciliation = other_flagged is not None
        booking.updated_at = now
        session.add(booking)

    session.commit()
    session.refresh(payment)

    return ReconciliationPaymentRead(
        id=payment.id,
        provider=payment.provider,
        purpose=payment.purpose,
        reference=payment.reference,
        provider_transaction_id=payment.provider_transaction_id,
        amount_ngn=payment.amount_ngn,
        currency=payment.currency,
        status=payment.status,
        channel=payment.channel,
        gateway_response=payment.gateway_response,
        authorization_url=payment.authorization_url,
        verified_at=payment.verified_at,
        paid_at=payment.paid_at,
        reconciliation_status=payment.reconciliation_status,
        reconciliation_reason=payment.reconciliation_reason,
        reconciled_at=payment.reconciled_at,
        reconciliation_notes=payment.reconciliation_notes,
        created_at=payment.created_at,
        booking_id=payment.booking_id,
        property_id=payment.property_id,
        payer_id=payment.payer_id,
        property=to_property_tiny(prop),
        payer=to_user_summary(payer),
        booking_status=booking.status if booking else None,
        booking_scheduled_at=booking.scheduled_at if booking else None,
        booking_payment_deadline=booking.payment_deadline if booking else None,
    )
