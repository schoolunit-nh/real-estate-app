from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, or_, select

from ..database import get_session
from ..models.deal import Inspection, Offer
from ..models.property import Property
from ..models.user import User
from ..rbac import get_current_user, has_permission, require_permission
from ..schemas.deal import (
    OfferCounterRequest,
    OfferCreate,
    OfferProofRevisionRequest,
    OfferRead,
    OfferStatusUpdate,
)
from ..security import new_id, utc_now
from ..services.fee_calculator import compute_property_fees
from ..services.hydrators import hydrate_offers
from ..services.notifications import notify_user

router = APIRouter(prefix="/api/offers", tags=["offers"])

EXPECTED_DEAL_TYPE = {
    "rent": "rental",
    "shortlet": "shortlet",
    "buy": "purchase",
    "land": "purchase",
    "off_plan": "purchase",
    "commercial": "purchase",
}


def _validate_proof_url(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    if not (cleaned.startswith("/uploads/") or cleaned.startswith("https://") or cleaned.startswith("http://")):
        raise HTTPException(status_code=400, detail="Invalid payment proof URL")
    return cleaned


def _is_property_host(user: User, prop: Property) -> bool:
    return user.role == "admin" or user.id in {prop.created_by_id, prop.landlord_id, prop.agent_id}


@router.post("", response_model=OfferRead, status_code=201)
def create_offer(
    payload: OfferCreate,
    user: User = Depends(require_permission("offers.create")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, payload.property_id)
    if not prop or prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="Offers can only be placed on available listings")
    if prop.status == "reserved":
        raise HTTPException(status_code=409, detail="This property is currently reserved for another active offer.")

    expected_type = EXPECTED_DEAL_TYPE.get(prop.listing_type, "purchase")
    if payload.deal_type != expected_type:
        raise HTTPException(
            status_code=400,
            detail=f"Deal type must be '{expected_type}' for a '{prop.listing_type}' listing",
        )

    if user.role != "admin" and user.id in {prop.created_by_id, prop.landlord_id, prop.agent_id}:
        raise HTTPException(status_code=400, detail="You cannot submit an offer on your own listing")

    if getattr(prop, "inspection_mode", "optional") == "required" and user.role == "customer":
        now = utc_now()
        viewed = session.exec(
            select(Inspection).where(
                Inspection.property_id == prop.id,
                Inspection.customer_id == user.id,
                or_(
                    Inspection.status == "completed",
                    (Inspection.status.in_(["confirmed", "paid"])) & (Inspection.scheduled_at <= now),
                ),
            )
        ).first()
        if not viewed:
            raise HTTPException(
                status_code=400,
                detail="This property requires a viewing before submitting an offer.",
            )

    fees = compute_property_fees(prop, base_price_ngn=payload.offered_amount_ngn)
    offer = Offer(
        id=new_id(),
        property_id=prop.id,
        customer_id=user.id,
        deal_type=payload.deal_type,
        offered_amount_ngn=payload.offered_amount_ngn,
        agency_fee_ngn=fees["agency_fee_ngn"],
        legal_fee_ngn=fees["legal_fee_ngn"],
        caution_fee_ngn=fees["caution_fee_ngn"],
        service_charge_ngn=fees["service_charge_ngn"],
        message=payload.message.strip(),
        status="submitted",
    )
    session.add(offer)

    partner_id = prop.agent_id or prop.landlord_id or prop.created_by_id
    partner = session.get(User, partner_id) if partner_id else None
    if partner and partner.id != user.id:
        notify_user(
            session,
            user=partner,
            category="offer",
            title="New offer received",
            body=f"{user.name} submitted an offer of ₦{payload.offered_amount_ngn:,} for {prop.title}.",
            target_route="/studio/deals",
            send_push=True,
            send_email=False,
            metadata={"offer_id": offer.id, "property_id": prop.id},
        )

    session.commit()
    session.refresh(offer)
    return hydrate_offers(session, [offer])[0]


@router.get("", response_model=List[OfferRead])
def list_offers(
    status: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if user.role == "admin":
        stmt = select(Offer)
    elif user.role == "customer":
        stmt = select(Offer).where(Offer.customer_id == user.id)
    else:
        prop_ids = session.exec(
            select(Property.id).where(
                or_(
                    Property.created_by_id == user.id,
                    Property.landlord_id == user.id,
                    Property.agent_id == user.id,
                )
            )
        ).all()
        if not prop_ids:
            return []
        stmt = select(Offer).where(Offer.property_id.in_(prop_ids))

    if status:
        stmt = stmt.where(Offer.status == status)
    stmt = stmt.order_by(Offer.updated_at.desc()).offset(offset).limit(limit)
    return hydrate_offers(session, session.exec(stmt).all())


@router.post("/{offer_id}/counter", response_model=OfferRead)
def counter_offer(
    offer_id: str,
    payload: OfferCounterRequest,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    offer = session.get(Offer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    prop = session.get(Property, offer.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Associated property not found")
    if not has_permission(user.role, "offers.manage_own") or not _is_property_host(user, prop):
        raise HTTPException(status_code=403, detail="Only the assigned agent, landlord, or admin can counter an offer")
    if offer.status != "submitted":
        raise HTTPException(status_code=400, detail="Only newly submitted offers can be countered")
    if prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="Associated property is no longer available")

    now = utc_now()
    fees = compute_property_fees(prop, base_price_ngn=payload.counter_amount_ngn)
    offer.counter_amount_ngn = payload.counter_amount_ngn
    offer.counter_by_id = user.id
    offer.counter_message = payload.message.strip()
    offer.counter_at = now
    offer.agency_fee_ngn = fees["agency_fee_ngn"]
    offer.legal_fee_ngn = fees["legal_fee_ngn"]
    offer.caution_fee_ngn = fees["caution_fee_ngn"]
    offer.service_charge_ngn = fees["service_charge_ngn"]
    offer.status = "countered"
    offer.updated_at = now
    session.add(offer)

    customer = session.get(User, offer.customer_id)
    if customer and customer.id != user.id:
        notify_user(
            session,
            user=customer,
            category="offer",
            title="Counter-offer received",
            body=f"{user.name} countered your offer for {prop.title} at ₦{payload.counter_amount_ngn:,}.",
            target_route="/account",
            send_push=True,
            send_email=True,
            metadata={"offer_id": offer.id, "property_id": prop.id},
        )

    session.commit()
    session.refresh(offer)
    return hydrate_offers(session, [offer])[0]


@router.post("/{offer_id}/accept-counter", response_model=OfferRead)
def accept_counter_offer(
    offer_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    offer = session.get(Offer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    prop = session.get(Property, offer.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Associated property not found")
    if user.role != "admin" and user.id != offer.customer_id:
        raise HTTPException(status_code=403, detail="Only the customer or admin can accept a counter-offer")
    if offer.status != "countered" or not offer.counter_amount_ngn:
        raise HTTPException(status_code=400, detail="This offer does not have an active counter-offer")
    if prop.status != "published":
        raise HTTPException(status_code=409, detail="This property is no longer available to reserve")

    now = utc_now()
    fees = compute_property_fees(prop, base_price_ngn=offer.counter_amount_ngn)
    offer.offered_amount_ngn = offer.counter_amount_ngn
    offer.agency_fee_ngn = fees["agency_fee_ngn"]
    offer.legal_fee_ngn = fees["legal_fee_ngn"]
    offer.caution_fee_ngn = fees["caution_fee_ngn"]
    offer.service_charge_ngn = fees["service_charge_ngn"]
    offer.status = "accepted"
    offer.updated_at = now
    prop.status = "reserved"
    prop.updated_at = now
    session.add(offer)
    session.add(prop)

    partner_id = prop.agent_id or prop.landlord_id or prop.created_by_id
    partner = session.get(User, partner_id) if partner_id else None
    if partner and partner.id != user.id:
        notify_user(
            session,
            user=partner,
            category="offer",
            title="Counter-offer accepted",
            body=f"{user.name} accepted your counter-offer of ₦{offer.offered_amount_ngn:,} for {prop.title}.",
            target_route="/studio/deals",
            send_push=True,
            send_email=False,
            metadata={"offer_id": offer.id, "property_id": prop.id},
        )

    session.commit()
    session.refresh(offer)
    return hydrate_offers(session, [offer])[0]


@router.patch("/{offer_id}/status", response_model=OfferRead)
def update_offer_status(
    offer_id: str,
    payload: OfferStatusUpdate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    offer = session.get(Offer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    prop = session.get(Property, offer.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Associated property not found")

    if offer.status in {"completed", "declined", "cancelled"}:
        raise HTTPException(status_code=400, detail=f"Offers in '{offer.status}' status cannot be modified")

    now = utc_now()

    if payload.status == "cancelled":
        if user.id != offer.customer_id and user.role != "admin":
            raise HTTPException(status_code=403, detail="Only the customer or admin can cancel an offer")
        if user.role != "admin" and offer.status not in {"submitted", "countered"}:
            raise HTTPException(status_code=400, detail="Only pending or countered offers can be cancelled by the customer")
    elif payload.status == "payment_pending_verification":
        is_customer_owner = user.id == offer.customer_id
        is_partner_owner = has_permission(user.role, "offers.mark_payment_pending") and _is_property_host(user, prop)
        if not is_customer_owner and not is_partner_owner:
            raise HTTPException(
                status_code=403,
                detail="Only the buyer, assigned representative, or admin can submit payment proof",
            )
        if offer.status != "accepted":
            raise HTTPException(
                status_code=400,
                detail="Offer must be accepted before submitting payment proof",
            )
        if prop.status not in {"published", "reserved"}:
            raise HTTPException(status_code=400, detail="Associated property is no longer available")
        ref_note = (payload.payment_reference_note or "").strip()
        proof = _validate_proof_url(payload.proof_url) if payload.proof_url is not None else offer.proof_url
        if not ref_note and not proof:
            raise HTTPException(status_code=400, detail="Provide a bank transfer reference or upload payment proof")
        offer.payment_reference_note = ref_note
        if payload.proof_url is not None:
            offer.proof_url = proof
        offer.proof_revision_note = ""
        offer.marked_paid_by_id = user.id
        if is_partner_owner and not is_customer_owner:
            offer.partner_confirmed_receipt = True
            offer.partner_confirmed_receipt_at = now
    else:
        if not has_permission(user.role, "offers.manage_own"):
            raise HTTPException(status_code=403, detail="Missing required permission(s): offers.manage_own")
        if not _is_property_host(user, prop):
            raise HTTPException(status_code=403, detail="Only the assigned agent, landlord, or admin can update offer status")

        allowed_transitions = {
            "submitted": {"accepted", "declined"},
            "countered": {"accepted", "declined"},
            "accepted": {"declined"},
            "payment_pending_verification": {"declined"},
        }
        if payload.status not in allowed_transitions.get(offer.status, set()):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot transition offer from '{offer.status}' to '{payload.status}'",
            )
        if payload.status == "accepted" and prop.status != "published":
            raise HTTPException(status_code=409, detail="Associated property is no longer available to reserve")

    offer.status = payload.status
    offer.updated_at = now
    if payload.status != "payment_pending_verification":
        if payload.payment_reference_note is not None:
            offer.payment_reference_note = payload.payment_reference_note.strip()
        if payload.proof_url is not None:
            offer.proof_url = _validate_proof_url(payload.proof_url)

    if payload.status in {"accepted", "payment_pending_verification"} and prop.status == "published":
        prop.status = "reserved"
        prop.updated_at = now
        session.add(prop)
    elif payload.status in {"declined", "cancelled"} and prop.status == "reserved":
        other_active = session.exec(
            select(Offer.id).where(
                Offer.property_id == prop.id,
                Offer.id != offer.id,
                Offer.status.in_(["accepted", "payment_pending_verification"]),
            )
        ).first()
        if not other_active:
            prop.status = "published"
            prop.updated_at = now
            session.add(prop)

    customer = session.get(User, offer.customer_id)
    if payload.status == "payment_pending_verification":
        partner_id = prop.agent_id or prop.landlord_id or prop.created_by_id
        partner = session.get(User, partner_id) if partner_id else None
        if user.id == offer.customer_id and partner and partner.id != user.id:
            notify_user(
                session,
                user=partner,
                category="offer",
                title="Buyer submitted payment proof",
                body=f"{user.name} submitted transfer proof for {prop.title}. Confirm receipt in Studio Deals.",
                target_route="/studio/deals",
                send_push=True,
                send_email=True,
                metadata={"offer_id": offer.id, "property_id": prop.id},
            )
        elif customer and customer.id != user.id:
            notify_user(
                session,
                user=customer,
                category="offer",
                title="Payment proof submitted for verification",
                body=f"Your payment reference for {prop.title} is awaiting Admin confirmation.",
                target_route="/account",
                send_push=True,
                send_email=False,
                metadata={"offer_id": offer.id, "property_id": prop.id},
            )
    elif customer and customer.id != user.id and payload.status in {"accepted", "declined"}:
        title_map = {
            "accepted": "Your offer was accepted",
            "declined": "Update on your offer",
        }
        body_map = {
            "accepted": f"Your offer for {prop.title} was accepted. Submit your bank transfer reference in your account once paid.",
            "declined": f"Your offer for {prop.title} was declined.",
        }
        notify_user(
            session,
            user=customer,
            category="offer",
            title=title_map[payload.status],
            body=body_map[payload.status],
            target_route="/account",
            send_push=True,
            send_email=False,
            metadata={"offer_id": offer.id, "property_id": prop.id},
        )

    session.add(offer)
    session.commit()
    session.refresh(offer)
    return hydrate_offers(session, [offer])[0]


@router.post("/{offer_id}/confirm-receipt", response_model=OfferRead)
def partner_confirm_receipt(
    offer_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    offer = session.get(Offer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    prop = session.get(Property, offer.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Associated property not found")
    if not has_permission(user.role, "offers.manage_own") or not _is_property_host(user, prop):
        raise HTTPException(status_code=403, detail="Only the assigned representative or admin can confirm receipt")
    if offer.status != "payment_pending_verification":
        raise HTTPException(status_code=400, detail="Payment proof has not been submitted yet")

    now = utc_now()
    offer.partner_confirmed_receipt = True
    offer.partner_confirmed_receipt_at = now
    offer.updated_at = now
    session.add(offer)

    customer = session.get(User, offer.customer_id)
    if customer and customer.id != user.id:
        notify_user(
            session,
            user=customer,
            category="offer",
            title="Representative confirmed transfer receipt",
            body=f"{user.name} confirmed receipt of your payment for {prop.title}. Admin will finalize the Buyer Ledger receipt.",
            target_route="/account",
            send_push=True,
            send_email=False,
            metadata={"offer_id": offer.id, "property_id": prop.id},
        )

    session.commit()
    session.refresh(offer)
    return hydrate_offers(session, [offer])[0]


@router.post("/{offer_id}/request-proof-revision", response_model=OfferRead)
def admin_request_proof_revision(
    offer_id: str,
    payload: OfferProofRevisionRequest,
    _admin: User = Depends(require_permission("transactions.finalize")),
    session: Session = Depends(get_session),
):
    offer = session.get(Offer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    prop = session.get(Property, offer.property_id)
    if offer.status != "payment_pending_verification":
        raise HTTPException(status_code=400, detail="Only offers pending payment verification can request proof revision")

    now = utc_now()
    note = payload.notes.strip()
    offer.status = "accepted"
    offer.proof_revision_note = note
    offer.partner_confirmed_receipt = False
    offer.partner_confirmed_receipt_at = None
    offer.updated_at = now
    session.add(offer)

    customer = session.get(User, offer.customer_id)
    if customer:
        notify_user(
            session,
            user=customer,
            category="offer",
            title="Updated payment proof needed",
            body=f"Admin requested updated payment proof for {prop.title if prop else 'your deal'}: {note}",
            target_route="/account",
            send_push=True,
            send_email=True,
            metadata={"offer_id": offer.id},
        )
    if prop:
        partner_id = prop.agent_id or prop.landlord_id or prop.created_by_id
        partner = session.get(User, partner_id) if partner_id else None
        if partner:
            notify_user(
                session,
                user=partner,
                category="offer",
                title="Admin requested clearer payment proof",
                body=f"Admin requested updated proof for {prop.title}: {note}",
                target_route="/studio/deals",
                send_push=True,
                send_email=False,
                metadata={"offer_id": offer.id},
            )

    session.commit()
    session.refresh(offer)
    return hydrate_offers(session, [offer])[0]
