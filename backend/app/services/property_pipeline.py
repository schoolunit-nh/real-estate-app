from datetime import datetime
import re
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlmodel import Session

from ..models.property import Property, PropertyReviewLog
from ..models.user import User
from ..schemas.property import (
    PropertyCreate,
    PropertyPhoto,
    PropertyRestoreRequest,
    PropertyReviewRequest,
    PropertySuspendRequest,
    PropertyUpdate,
)
from ..security import new_id, utc_now
from .nigeria_dataset import resolve_coordinates_for_place, upsert_location_from_property
from .notifications import notify_user


def normalize_gallery(
    gallery: Optional[List[PropertyPhoto | Dict[str, Any]]],
    images: Optional[List[str]],
    existing_gallery: Optional[List[Dict[str, Any]]] = None,
) -> tuple[List[str], List[Dict[str, Any]]]:
    """Keep Property.images and Property.gallery synchronized in both directions."""
    if gallery is not None:
        normalized: List[Dict[str, Any]] = []
        for item in gallery:
            raw = item.model_dump() if hasattr(item, "model_dump") else dict(item)
            url = str(raw.get("url") or "").strip()
            if not url:
                continue
            thumb = str(raw.get("thumbnail_url") or "").strip() or url
            section = str(raw.get("section") or "Other").strip() or "Other"
            caption = str(raw.get("caption") or "").strip()
            normalized.append(
                {
                    "url": url,
                    "thumbnail_url": thumb,
                    "section": section,
                    "caption": caption,
                }
            )
        return [g["url"] for g in normalized], normalized

    if images is not None:
        existing_by_url: Dict[str, Dict[str, Any]] = {}
        for item in existing_gallery or []:
            u = str(item.get("url") or "").strip()
            if u and u not in existing_by_url:
                existing_by_url[u] = item

        synced_images: List[str] = []
        synced_gallery: List[Dict[str, Any]] = []
        for idx, raw_url in enumerate(images):
            url = str(raw_url or "").strip()
            if not url:
                continue
            synced_images.append(url)
            prev = existing_by_url.get(url)
            if prev:
                synced_gallery.append(
                    {
                        "url": url,
                        "thumbnail_url": str(prev.get("thumbnail_url") or url),
                        "section": str(prev.get("section") or ("Exterior" if idx == 0 else "Other")),
                        "caption": str(prev.get("caption") or ""),
                    }
                )
            else:
                synced_gallery.append(
                    {
                        "url": url,
                        "thumbnail_url": url,
                        "section": "Exterior" if idx == 0 else "Other",
                        "caption": "",
                    }
                )
        return synced_images, synced_gallery

    return [], []


def _slugify(text: str) -> str:
    clean = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    suffix = new_id()[-6:].lower()
    return f"{clean[:48]}-{suffix}" if clean else f"property-{suffix}"


def _log_review(
    session: Session,
    property_id: str,
    actor_id: str,
    from_status: str,
    to_status: str,
    notes: str = "",
) -> None:
    session.add(
        PropertyReviewLog(
            id=new_id(),
            property_id=property_id,
            actor_id=actor_id,
            from_status=from_status,
            to_status=to_status,
            notes=notes,
        )
    )


def user_owns_or_linked(user: User, prop: Property) -> bool:
    return (
        user.role == "admin"
        or prop.created_by_id == user.id
        or prop.landlord_id == user.id
        or prop.agent_id == user.id
    )


def _validate_partner(session: Session, user_id: Optional[str], expected_role: str) -> Optional[str]:
    if not user_id:
        return None
    partner = session.get(User, user_id)
    if not partner or partner.role != expected_role:
        raise HTTPException(status_code=400, detail=f"Selected partner is not a valid {expected_role}")
    return partner.id


def create_property_draft(session: Session, creator: User, payload: PropertyCreate) -> Property:
    landlord_id = payload.landlord_id or (creator.id if creator.role == "landlord" else None)
    agent_id = payload.agent_id or (creator.id if creator.role == "agent" else None)

    if landlord_id:
        _validate_partner(session, landlord_id, "landlord")
    if agent_id:
        _validate_partner(session, agent_id, "agent")

    if payload.submit_for_review and not advertiser_can_publish(creator):
        raise HTTPException(
            status_code=403,
            detail="Verify your identity before submitting listings for review. Save it as a draft for now.",
        )
    initial_status = "pending_review" if payload.submit_for_review else "draft"
    now = datetime.utcnow()
    state = payload.state.strip()
    area = payload.area.strip()
    city = payload.city.strip() or area or state
    address = payload.address.strip()
    if payload.latitude is not None and payload.longitude is not None:
        coords: Optional[tuple[float, float]] = (payload.latitude, payload.longitude)
    else:
        coords = resolve_coordinates_for_place(session, state, area)
    synced_images, synced_gallery = normalize_gallery(payload.gallery, payload.images)
    prop = Property(
        id=new_id(),
        slug=_slugify(f"{payload.title}-{area or city or state}"),
        title=payload.title.strip(),
        summary=payload.summary.strip(),
        description=payload.description.strip(),
        listing_type=payload.listing_type,
        property_type=payload.property_type,
        price_ngn=max(payload.price_ngn, 0),
        rent_period=payload.rent_period,
        agency_fee_ngn=max(payload.agency_fee_ngn, 0),
        legal_fee_ngn=max(payload.legal_fee_ngn, 0),
        caution_fee_ngn=max(payload.caution_fee_ngn, 0),
        service_charge_ngn=max(payload.service_charge_ngn, 0),
        state=state,
        city=city,
        area=area,
        address=address,
        latitude=coords[0] if coords else None,
        longitude=coords[1] if coords else None,
        bedrooms=max(payload.bedrooms, 0),
        bathrooms=max(payload.bathrooms, 0),
        toilets=max(payload.toilets, 0),
        parking_spaces=max(payload.parking_spaces, 0),
        floors=max(payload.floors, 0),
        area_sqm=max(payload.area_sqm, 0),
        furnishing=payload.furnishing,
        amenities=payload.amenities,
        images=synced_images,
        gallery=synced_gallery,
        title_document_type=payload.title_document_type,
        title_document_url=payload.title_document_url,
        title_verified=False,
        title_verification_status="pending" if payload.title_document_url else "unverified",
        listing_tier=(
            "free"
            if payload.listing_type in {"rent", "shortlet"}
            else (payload.listing_tier or "basic_sale")
        ),
        tier_payment_status="not_required",
        tier_amount_ngn=0,
        created_by_id=creator.id,
        landlord_id=landlord_id,
        agent_id=agent_id,
        status=initial_status,
        submitted_at=now if payload.submit_for_review else None,
        created_at=now,
        updated_at=now,
    )
    session.add(prop)
    _log_review(
        session,
        prop.id,
        creator.id,
        "new",
        initial_status,
        "Submitted directly for admin review" if payload.submit_for_review else "Created as draft",
    )
    session.commit()
    session.refresh(prop)
    return prop


def update_property_listing(
    session: Session,
    actor: User,
    prop: Property,
    payload: PropertyUpdate,
) -> Property:
    if not user_owns_or_linked(actor, prop):
        raise HTTPException(status_code=403, detail="You cannot edit this property")
    if prop.status in {"sold", "rented"} and actor.role != "admin":
        raise HTTPException(status_code=400, detail="Closed properties cannot be edited by uploaders")

    data = payload.model_dump(exclude_unset=True)
    if "landlord_id" in data and data["landlord_id"]:
        _validate_partner(session, data["landlord_id"], "landlord")
    if "agent_id" in data and data["agent_id"]:
        _validate_partner(session, data["agent_id"], "agent")
    if "is_featured" in data and actor.role != "admin":
        data.pop("is_featured")

    if "gallery" in data or "images" in data:
        raw_gallery = data.pop("gallery", None)
        raw_images = data.pop("images", None)
        synced_images, synced_gallery = normalize_gallery(
            raw_gallery,
            raw_images,
            existing_gallery=prop.gallery,
        )
        prop.images = synced_images
        prop.gallery = synced_gallery

    for str_field in ("state", "city", "area", "address"):
        if str_field in data and data[str_field] is not None:
            data[str_field] = str(data[str_field]).strip()

    location_changed = any(k in data for k in ("state", "area"))
    coords_provided = "latitude" in data or "longitude" in data
    published_loc_changed = any(k in data for k in ("state", "city", "area", "latitude", "longitude"))

    for field, value in data.items():
        setattr(prop, field, value)

    if not prop.city:
        prop.city = prop.area or prop.state

    if location_changed and not coords_provided:
        coords = resolve_coordinates_for_place(session, prop.state, prop.area)
        if coords:
            prop.latitude, prop.longitude = coords

    now = utc_now()
    prop.updated_at = now

    # Re-approval safeguard: any non-admin edit to a live/reserved listing moves it back to pending_review.
    if actor.role != "admin" and prop.status in {"published", "reserved"}:
        prev_status = prop.status
        prop.status = "pending_review"
        prop.submitted_at = now
        prop.review_notes = "Edited after publishing - awaiting admin re-approval."
        _log_review(
            session,
            prop.id,
            actor.id,
            prev_status,
            "pending_review",
            "Live listing modified by uploader; moved back to pending_review for re-approval.",
        )
    elif prop.status == "published" and published_loc_changed:
        upsert_location_from_property(session, prop)

    session.add(prop)
    session.commit()
    session.refresh(prop)
    return prop


def advertiser_can_publish(user: User) -> bool:
    """Landlords and agents stay in "test mode" (nothing goes live) until their KYC is verified.

    Approved KYC sets ``is_verified_partner``; staff accounts are never gated.
    """
    if user.role not in {"landlord", "agent"}:
        return True
    return bool(user.is_verified_partner)


def submit_property_for_review(session: Session, actor: User, prop: Property) -> Property:
    if not user_owns_or_linked(actor, prop):
        raise HTTPException(status_code=403, detail="You cannot submit this property")
    if prop.status not in {"draft", "changes_requested", "rejected"}:
        raise HTTPException(
            status_code=400,
            detail=f"Property in '{prop.status}' status cannot be submitted for review",
        )
    if not advertiser_can_publish(actor):
        raise HTTPException(
            status_code=403,
            detail="Verify your identity before submitting listings for review.",
        )
    prev = prop.status
    now = utc_now()
    prop.status = "pending_review"
    prop.submitted_at = now
    prop.updated_at = now
    _log_review(session, prop.id, actor.id, prev, "pending_review", "Submitted for admin review")
    session.add(prop)
    session.commit()
    session.refresh(prop)
    return prop


def review_property(
    session: Session,
    admin: User,
    prop: Property,
    payload: PropertyReviewRequest,
) -> Property:
    if prop.status in {"sold", "rented"}:
        raise HTTPException(status_code=400, detail="Closed properties cannot be reviewed or re-published")
    if payload.decision in {"request_changes", "reject"} and not payload.notes.strip():
        raise HTTPException(status_code=400, detail="Please include review notes for the uploader")

    if payload.decision == "approve":
        owner = session.get(User, prop.created_by_id)
        if owner is not None and not advertiser_can_publish(owner):
            raise HTTPException(
                status_code=400,
                detail="The owner of this listing hasn't verified their identity yet, so it can't be published.",
            )

    prev = prop.status
    now = utc_now()
    decision_map = {
        "approve": "published",
        "request_changes": "changes_requested",
        "reject": "rejected",
    }
    next_status = decision_map[payload.decision]
    prop.status = next_status
    prop.reviewed_by_id = admin.id
    prop.reviewed_at = now
    prop.review_notes = payload.notes.strip() or None
    prop.updated_at = now

    if payload.title_verification_status is not None:
        prop.title_verification_status = payload.title_verification_status
        prop.title_verified = payload.title_verification_status == "verified"
    elif payload.title_verified is not None:
        prop.title_verified = payload.title_verified
        prop.title_verification_status = "verified" if payload.title_verified else (
            "pending" if prop.title_document_url else "unverified"
        )
    elif prop.title_document_url and prop.title_verification_status == "unverified":
        prop.title_verification_status = "pending"

    if payload.title_verification_notes is not None:
        prop.title_verification_notes = payload.title_verification_notes.strip() or None

    if next_status == "published" and not prop.published_at:
        prop.published_at = now
    if next_status == "published":
        if prop.latitude is None or prop.longitude is None:
            coords = resolve_coordinates_for_place(session, prop.state, prop.area)
            if coords:
                prop.latitude, prop.longitude = coords
        upsert_location_from_property(session, prop)

    _log_review(
        session,
        prop.id,
        admin.id,
        prev,
        next_status,
        payload.notes.strip() or f"Admin decision: {payload.decision}",
    )
    session.add(prop)

    uploader = session.get(User, prop.created_by_id)
    if uploader and uploader.id != admin.id:
        title_map = {
            "approve": "Your listing is now live!",
            "request_changes": "Changes requested on your listing",
            "reject": "Listing submission rejected",
        }
        body_map = {
            "approve": f"{prop.title} passed admin review and is live on JajaRent.",
            "request_changes": f"Admin requested changes on {prop.title}: {payload.notes.strip()}",
            "reject": f"{prop.title} was rejected: {payload.notes.strip()}",
        }
        notify_user(
            session,
            user=uploader,
            category="property_review",
            title=title_map[payload.decision],
            body=body_map[payload.decision],
            target_route=f"/studio/properties/{prop.id}/edit" if payload.decision != "approve" else f"/properties/{prop.slug}",
            send_push=True,
            send_email=False,
            metadata={"property_id": prop.id, "decision": payload.decision},
        )

    if next_status == "published":
        from ..routers.alerts_and_saved import match_search_alerts_for_property

        match_search_alerts_for_property(session, prop)

    session.commit()
    session.refresh(prop)
    return prop


def suspend_property(
    session: Session,
    admin: User,
    prop: Property,
    payload: PropertySuspendRequest,
) -> Property:
    reason = payload.reason.strip()
    if not reason:
        raise HTTPException(status_code=400, detail="Please provide a suspension reason")
    if prop.status in {"sold", "rented"}:
        raise HTTPException(status_code=400, detail="Closed properties cannot be suspended")

    prev = prop.status
    now = utc_now()
    prop.status = "suspended"
    prop.review_notes = reason
    prop.reviewed_by_id = admin.id
    prop.reviewed_at = now
    prop.updated_at = now

    _log_review(session, prop.id, admin.id, prev, "suspended", f"Admin suspended listing: {reason}")
    session.add(prop)

    uploader = session.get(User, prop.created_by_id)
    if uploader and uploader.id != admin.id:
        notify_user(
            session,
            user=uploader,
            category="property_review",
            title="Listing suspended by admin",
            body=f"{prop.title} was suspended: {reason}",
            target_route="/studio/properties",
        )

    session.commit()
    session.refresh(prop)
    return prop


def restore_property(
    session: Session,
    admin: User,
    prop: Property,
    payload: PropertyRestoreRequest,
) -> Property:
    if prop.status != "suspended":
        raise HTTPException(status_code=400, detail="Only suspended properties can be restored")

    prev = prop.status
    now = utc_now()
    prop.status = payload.target_status
    prop.review_notes = payload.notes.strip() or None
    prop.reviewed_by_id = admin.id
    prop.reviewed_at = now
    prop.updated_at = now
    if payload.target_status == "published" and not prop.published_at:
        prop.published_at = now

    _log_review(
        session,
        prop.id,
        admin.id,
        prev,
        payload.target_status,
        payload.notes.strip() or f"Admin restored listing to {payload.target_status}",
    )
    session.add(prop)

    uploader = session.get(User, prop.created_by_id)
    if uploader and uploader.id != admin.id:
        notify_user(
            session,
            user=uploader,
            category="property_review",
            title="Listing restored",
            body=f"{prop.title} has been restored to {payload.target_status.replace('_', ' ')}.",
            target_route="/studio/properties",
        )

    session.commit()
    session.refresh(prop)
    return prop
