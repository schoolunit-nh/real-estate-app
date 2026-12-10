from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, or_, select

from ..database import get_session
from ..models.deal import Offer
from ..models.property import Property
from ..models.user import User
from ..rbac import get_current_user, has_permission, require_permission
from ..schemas.deal import OfferCreate, OfferRead, OfferStatusUpdate
from ..security import new_id, utc_now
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
    if not (cleaned.startswith("/uploads/") or cleaned.startswith("https://")):
        raise HTTPException(status_code=400, detail="Invalid payment proof URL")
    return cleaned


@router.post("", response_model=OfferRead, status_code=201)
def create_offer(
    payload: OfferCreate,
    user: User = Depends(require_permission("offers.create")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, payload.property_id)
    if not prop or prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="Offers can only be placed on available listings")

    expected_type = EXPECTED_DEAL_TYPE.get(prop.listing_type, "purchase")
    if payload.deal_type != expected_type:
        raise HTTPException(
            status_code=400,
            detail=f"Deal type must be '{expected_type}' for a '{prop.listing_type}' listing",
        )

    if user.role != "admin" and user.id in {prop.created_by_id, prop.landlord_id, prop.agent_id}:
        raise HTTPException(status_code=400, detail="You cannot submit an offer on your own listing")

    offer = Offer(
        id=new_id(),
        property_id=prop.id,
        customer_id=user.id,
        deal_type=payload.deal_type,
        offered_amount_ngn=payload.offered_amount_ngn,
        agency_fee_ngn=max(prop.agency_fee_ngn, 0),
        legal_fee_ngn=max(prop.legal_fee_ngn, 0),
        caution_fee_ngn=max(prop.caution_fee_ngn, 0),
        service_charge_ngn=max(prop.service_charge_ngn, 0),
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

    if payload.status == "cancelled":
        if user.id != offer.customer_id and user.role != "admin":
            raise HTTPException(status_code=403, detail="Only the customer or admin can cancel an offer")
        if user.role != "admin" and offer.status != "submitted":
            raise HTTPException(status_code=400, detail="Only submitted offers can be cancelled by the customer")
    else:
        required_perm = (
            "offers.mark_payment_pending"
            if payload.status == "payment_pending_verification"
            else "offers.manage_own"
        )
        if not has_permission(user.role, required_perm):
            raise HTTPException(status_code=403, detail=f"Missing required permission(s): {required_perm}")
        is_owner = user.role == "admin" or user.id in {prop.created_by_id, prop.landlord_id, prop.agent_id}
        if not is_owner:
            raise HTTPException(status_code=403, detail="Only the assigned agent, landlord, or admin can update offer status")

        allowed_transitions = {
            "submitted": {"accepted", "declined", "payment_pending_verification"},
            "accepted": {"payment_pending_verification", "declined"},
            "payment_pending_verification": {"declined"},
        }
        if payload.status not in allowed_transitions.get(offer.status, set()):
            raise HTTPException(
                status_code=400,
                detail=f"Cannot transition offer from '{offer.status}' to '{payload.status}'",
            )
        if payload.status in {"accepted", "payment_pending_verification"} and prop.status not in {"published", "reserved"}:
            raise HTTPException(status_code=400, detail="Associated property is no longer available")

    now = utc_now()
    offer.status = payload.status
    offer.updated_at = now
    if payload.payment_reference_note is not None:
        offer.payment_reference_note = payload.payment_reference_note.strip()
    if payload.proof_url is not None:
        offer.proof_url = _validate_proof_url(payload.proof_url)

    if payload.status == "payment_pending_verification":
        offer.marked_paid_by_id = user.id
        if prop.status == "published":
            prop.status = "reserved"
            prop.updated_at = now
            session.add(prop)
    elif payload.status == "accepted" and prop.status == "published":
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
    if customer and customer.id != user.id and payload.status in {"accepted", "declined", "payment_pending_verification"}:
        title_map = {
            "accepted": "Your offer was accepted",
            "declined": "Update on your offer",
            "payment_pending_verification": "Payment proof submitted for verification",
        }
        body_map = {
            "accepted": f"Your offer for {prop.title} was accepted. Coordinate payment with the representative.",
            "declined": f"Your offer for {prop.title} was declined.",
            "payment_pending_verification": f"Your payment reference for {prop.title} is awaiting Admin confirmation.",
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
