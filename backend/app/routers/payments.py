from datetime import timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from sqlmodel import Session, SQLModel, select

from ..database import get_session
from ..models.property import Property
from ..models.user import User
from ..rbac import require_permission
from ..security import new_id, utc_now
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


def _activate_listing_tier(session: Session, prop: Property, tier: str, reference: str) -> Property:
    tier_cfg = SALE_PROMOTION_TIERS.get(tier)
    if not tier_cfg:
        raise HTTPException(status_code=400, detail=f"Unsupported promotion tier: {tier}")
    now = utc_now()
    prop.listing_tier = tier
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
        )
    session.commit()
    session.refresh(prop)
    return prop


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
            "property_id": prop.id,
            "user_id": user.id,
            "tier": payload.tier,
        },
    )

    prop.listing_tier = payload.tier
    prop.tier_payment_status = "pending_payment"
    prop.tier_amount_ngn = tier_cfg["amount_ngn"]
    prop.tier_payment_reference = reference
    prop.updated_at = utc_now()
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
def verify_paystack_promotion(
    reference: str = Query(..., min_length=4),
    session: Session = Depends(get_session),
):
    prop = session.exec(
        select(Property).where(Property.tier_payment_reference == reference)
    ).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Payment reference not found")

    if prop.tier_payment_status == "paid":
        return {
            "status": "paid",
            "property_id": prop.id,
            "listing_tier": prop.listing_tier,
            "featured_until": prop.featured_until,
        }

    paystack = PaystackService()
    data = paystack.verify_transaction(reference)
    if data.get("status") != "success":
        prop.tier_payment_status = "failed"
        session.add(prop)
        session.commit()
        raise HTTPException(
            status_code=402,
            detail=f"Paystack transaction status is '{data.get('status', 'failed')}'",
        )

    tier = (data.get("metadata") or {}).get("tier") or prop.listing_tier
    if tier not in SALE_PROMOTION_TIERS:
        tier = "featured_sale"
    updated = _activate_listing_tier(session, prop, tier, reference)
    return {
        "status": "paid",
        "property_id": updated.id,
        "listing_tier": updated.listing_tier,
        "featured_until": updated.featured_until,
    }


@router.post("/api/payments/paystack/webhook")
async def paystack_webhook(
    request: Request,
    x_paystack_signature: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
):
    raw_body = await request.body()
    paystack = PaystackService()
    if not paystack.verify_webhook_signature(raw_body, x_paystack_signature):
        raise HTTPException(status_code=401, detail="Invalid Paystack signature")

    event = await request.json()
    if event.get("event") == "charge.success":
        data = event.get("data") or {}
        reference = data.get("reference")
        if reference:
            prop = session.exec(
                select(Property).where(Property.tier_payment_reference == reference)
            ).first()
            if prop and prop.tier_payment_status != "paid":
                tier = (data.get("metadata") or {}).get("tier") or prop.listing_tier
                if tier not in SALE_PROMOTION_TIERS:
                    tier = "featured_sale"
                _activate_listing_tier(session, prop, tier, reference)

    return {"received": True}
