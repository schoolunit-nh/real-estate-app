from datetime import datetime, timedelta
import re
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlmodel import Session, select

from ..models.deal import Offer
from ..models.property import Property, PropertyReviewLog
from ..models.user import User
from ..schemas.property import (
    AgentLinkDecisionRequest,
    LandlordLinkDecisionRequest,
    PropertyCreate,
    PropertyPhoto,
    PropertyRestoreRequest,
    PropertyReviewRequest,
    PropertySuspendRequest,
    PropertyUpdate,
)
from ..security import new_id, utc_now
from .fee_calculator import FEE_DEFAULT_MODES, compute_property_fees, resolve_fee_spec
from .nigeria_dataset import resolve_coordinates_for_place, upsert_location_from_property
from .notifications import notify_user


CORE_DEAL_LOCKED_FIELDS = {
    "price_ngn",
    "listing_type",
    "property_type",
    "rent_period",
    "agency_fee_ngn",
    "agency_fee_mode",
    "agency_fee_pct",
    "legal_fee_ngn",
    "legal_fee_mode",
    "legal_fee_pct",
    "caution_fee_ngn",
    "caution_fee_mode",
    "caution_fee_pct",
    "service_charge_ngn",
    "service_charge_mode",
    "service_charge_pct",
    "inspection_fee_ngn",
    "inspection_mode",
    "state",
    "city",
    "area",
    "address",
    "title_document_type",
    "title_document_url",
    "landlord_id",
}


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
    if user.role == "admin":
        return True
    if prop.created_by_id == user.id:
        return True
    if prop.agent_id == user.id:
        return getattr(prop, "agent_link_status", "approved") in {"approved", "none"}
    if prop.landlord_id == user.id:
        return getattr(prop, "landlord_link_status", "approved") in {"approved", "none"}
    return False


def _value_differs(current: Any, incoming: Any) -> bool:
    """Compare live property field against staged payload so unchanged fields do not pollute diffs."""
    if current == incoming:
        return False
    if isinstance(current, list) and isinstance(incoming, list):
        return current != incoming
    if current is None and incoming in ("", []):
        return False
    if incoming is None and current in ("", []):
        return False
    return True


def _validate_partner(session: Session, user_id: Optional[str], expected_role: str) -> Optional[User]:
    if not user_id:
        return None
    partner = session.get(User, user_id)
    if not partner or partner.role != expected_role or not partner.is_active or partner.is_suspended:
        raise HTTPException(status_code=400, detail=f"Selected partner is not an active {expected_role}")
    return partner


def has_active_deals(session: Session, property_id: str) -> bool:
    active_offer = session.exec(
        select(Offer.id).where(
            Offer.property_id == property_id,
            Offer.status.in_(["submitted", "countered", "accepted", "payment_pending_verification"]),
        )
    ).first()
    return active_offer is not None


def _apply_fee_fields_on_create(payload: PropertyCreate) -> Dict[str, Any]:
    base_price = max(payload.price_ngn, 0)
    agency_mode, agency_pct, agency_ngn = resolve_fee_spec(
        base_price_ngn=base_price,
        requested_mode=payload.agency_fee_mode,
        requested_pct=payload.agency_fee_pct,
        requested_ngn=payload.agency_fee_ngn,
        default_mode=FEE_DEFAULT_MODES["agency_fee"],
    )
    legal_mode, legal_pct, legal_ngn = resolve_fee_spec(
        base_price_ngn=base_price,
        requested_mode=payload.legal_fee_mode,
        requested_pct=payload.legal_fee_pct,
        requested_ngn=payload.legal_fee_ngn,
        default_mode=FEE_DEFAULT_MODES["legal_fee"],
    )
    caution_mode, caution_pct, caution_ngn = resolve_fee_spec(
        base_price_ngn=base_price,
        requested_mode=payload.caution_fee_mode,
        requested_pct=payload.caution_fee_pct,
        requested_ngn=payload.caution_fee_ngn,
        default_mode=FEE_DEFAULT_MODES["caution_fee"],
    )
    service_mode, service_pct, service_ngn = resolve_fee_spec(
        base_price_ngn=base_price,
        requested_mode=payload.service_charge_mode,
        requested_pct=payload.service_charge_pct,
        requested_ngn=payload.service_charge_ngn,
        default_mode=FEE_DEFAULT_MODES["service_charge"],
    )
    return {
        "agency_fee_mode": agency_mode,
        "agency_fee_pct": agency_pct,
        "agency_fee_ngn": agency_ngn,
        "legal_fee_mode": legal_mode,
        "legal_fee_pct": legal_pct,
        "legal_fee_ngn": legal_ngn,
        "caution_fee_mode": caution_mode,
        "caution_fee_pct": caution_pct,
        "caution_fee_ngn": caution_ngn,
        "service_charge_mode": service_mode,
        "service_charge_pct": service_pct,
        "service_charge_ngn": service_ngn,
    }


def _sync_fees_into_dict(target: Any, data: Dict[str, Any]) -> None:
    base_price = max(int(data.get("price_ngn", getattr(target, "price_ngn", 0)) or 0), 0)
    for prefix, default_mode in FEE_DEFAULT_MODES.items():
        mode_key = f"{prefix}_mode"
        pct_key = f"{prefix}_pct"
        ngn_key = f"{prefix}_ngn"
        touched = any(k in data for k in ("price_ngn", mode_key, pct_key, ngn_key))
        if not touched:
            continue
        req_mode = data.get(mode_key, getattr(target, mode_key, default_mode))
        req_pct = data.get(pct_key, getattr(target, pct_key, None))
        req_ngn = data.get(ngn_key, getattr(target, ngn_key, 0))
        if ngn_key in data and pct_key not in data and mode_key not in data:
            req_pct = None
            req_mode = "fixed"
        mode, pct, ngn = resolve_fee_spec(
            base_price_ngn=base_price,
            requested_mode=req_mode,
            requested_pct=req_pct,
            requested_ngn=req_ngn,
            default_mode=default_mode,
        )
        data[mode_key] = mode
        data[pct_key] = pct
        data[ngn_key] = ngn


def create_property_draft(session: Session, creator: User, payload: PropertyCreate) -> Property:
    landlord_id = payload.landlord_id or (creator.id if creator.role == "landlord" else None)
    agent_id = payload.agent_id or (creator.id if creator.role == "agent" else None)

    landlord_user = _validate_partner(session, landlord_id, "landlord") if landlord_id else None
    agent_user = _validate_partner(session, agent_id, "agent") if agent_id else None

    if payload.submit_for_review and not advertiser_can_publish(creator):
        raise HTTPException(
            status_code=403,
            detail="Verify your identity before submitting listings for review. Save it as a draft for now.",
        )
    initial_status = "pending_review" if payload.submit_for_review else "draft"
    now = utc_now()
    state = payload.state.strip()
    area = payload.area.strip()
    city = payload.city.strip() or area or state
    address = payload.address.strip()
    if payload.latitude is not None and payload.longitude is not None:
        coords: Optional[tuple[float, float]] = (payload.latitude, payload.longitude)
    else:
        coords = resolve_coordinates_for_place(session, state, area)
    synced_images, synced_gallery = normalize_gallery(payload.gallery, payload.images)
    fee_fields = _apply_fee_fields_on_create(payload)

    link_status = "none"
    link_requested_by: Optional[str] = None
    link_decided_at: Optional[datetime] = None
    if landlord_id:
        if creator.role in {"landlord", "admin"} or landlord_id == creator.id:
            link_status = "approved"
            link_decided_at = now
        else:
            link_status = "pending_approval"
            link_requested_by = creator.id

    agent_link_status = "none"
    agent_link_requested_by: Optional[str] = None
    agent_link_decided_at: Optional[datetime] = None
    if agent_id:
        if creator.role in {"agent", "admin"} or agent_id == creator.id:
            agent_link_status = "approved"
            agent_link_decided_at = now
        else:
            agent_link_status = "pending_approval"
            agent_link_requested_by = creator.id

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
        **fee_fields,
        inspection_fee_ngn=max(payload.inspection_fee_ngn, 0),
        inspection_mode=payload.inspection_mode,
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
        landlord_link_status=link_status,
        landlord_mandate_url=payload.landlord_mandate_url,
        landlord_link_requested_by_id=link_requested_by,
        landlord_link_decided_at=link_decided_at,
        agent_link_status=agent_link_status,
        agent_link_requested_by_id=agent_link_requested_by,
        agent_link_decided_at=agent_link_decided_at,
        status=initial_status,
        submitted_at=now if payload.submit_for_review else None,
        draft_expires_at=(now + timedelta(days=30)) if initial_status == "draft" else None,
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

    if link_status == "pending_approval" and landlord_user and landlord_user.id != creator.id:
        notify_user(
            session,
            user=landlord_user,
            category="property_review",
            title="Approve landlord listing link",
            body=f"{creator.name} requested to link you as landlord on {prop.title}. Review and approve or decline in Studio.",
            target_route="/studio/properties",
            send_push=True,
            send_email=True,
            metadata={"property_id": prop.id, "landlord_link_status": "pending_approval"},
        )

    if agent_link_status == "pending_approval" and agent_user and agent_user.id != creator.id:
        notify_user(
            session,
            user=agent_user,
            category="property_review",
            title="Approve agent listing assignment",
            body=f"{creator.name} requested to assign you as the licensed agent on {prop.title}. Review and approve or decline in Studio.",
            target_route="/studio/properties",
            send_push=True,
            send_email=True,
            metadata={"property_id": prop.id, "agent_link_status": "pending_approval"},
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
    landlord_target: Optional[User] = None
    agent_target: Optional[User] = None
    if "landlord_id" in data and data["landlord_id"]:
        landlord_target = _validate_partner(session, data["landlord_id"], "landlord")
    if "agent_id" in data and data["agent_id"]:
        agent_target = _validate_partner(session, data["agent_id"], "agent")
    if "is_featured" in data and actor.role != "admin":
        data.pop("is_featured")

    for str_field in ("state", "city", "area", "address"):
        if str_field in data and data[str_field] is not None:
            data[str_field] = str(data[str_field]).strip()

    now = utc_now()

    # Protect reserved listings / active deals from mutating core terms or pulling listing offline
    if actor.role != "admin" and prop.status == "reserved":
        touched_core = [k for k in data.keys() if k in CORE_DEAL_LOCKED_FIELDS]
        if touched_core:
            raise HTTPException(
                status_code=409,
                detail="This property is reserved for an active deal; pricing, fees, location, and title terms cannot be modified.",
            )

    if "gallery" in data or "images" in data:
        raw_gallery = data.pop("gallery", None)
        raw_images = data.pop("images", None)
        synced_images, synced_gallery = normalize_gallery(
            raw_gallery,
            raw_images,
            existing_gallery=prop.gallery,
        )
        data["images"] = synced_images
        data["gallery"] = synced_gallery

    _sync_fees_into_dict(prop, data)

    # Non-admin edits to published or reserved listings stage pending edits without taking the listing offline
    if actor.role != "admin" and prop.status in {"published", "reserved"}:
        if "landlord_id" in data:
            new_ll_id = data.pop("landlord_id")
            mandate_url = data.pop("landlord_mandate_url", prop.landlord_mandate_url)
            if new_ll_id != prop.landlord_id:
                prop.landlord_id = new_ll_id
                prop.landlord_mandate_url = mandate_url
                if new_ll_id:
                    prop.landlord_link_status = "approved" if actor.role == "landlord" or new_ll_id == actor.id else "pending_approval"
                    prop.landlord_link_requested_by_id = None if prop.landlord_link_status == "approved" else actor.id
                    prop.landlord_link_decided_at = now if prop.landlord_link_status == "approved" else None
                else:
                    prop.landlord_link_status = "none"
                    prop.landlord_link_requested_by_id = None
                    prop.landlord_link_decided_at = None
        if "agent_id" in data:
            new_ag_id = data.pop("agent_id")
            if new_ag_id != prop.agent_id:
                prop.agent_id = new_ag_id
                if new_ag_id:
                    prop.agent_link_status = "approved" if actor.role == "agent" or new_ag_id == actor.id else "pending_approval"
                    prop.agent_link_requested_by_id = None if prop.agent_link_status == "approved" else actor.id
                    prop.agent_link_decided_at = now if prop.agent_link_status == "approved" else None
                else:
                    prop.agent_link_status = "none"
                    prop.agent_link_requested_by_id = None
                    prop.agent_link_decided_at = None

        staged = dict(prop.pending_edit_json or {})
        for field_key, incoming_val in data.items():
            if _value_differs(getattr(prop, field_key, None), incoming_val):
                staged[field_key] = incoming_val
            elif field_key in staged:
                staged.pop(field_key, None)
        prop.pending_edit_json = staged if staged else None
        prop.has_pending_edit = bool(staged)
        prop.updated_at = now
        if staged:
            _log_review(
                session,
                prop.id,
                actor.id,
                prop.status,
                prop.status,
                "Staged listing edits for admin review while keeping listing live.",
            )
        session.add(prop)
        if prop.landlord_link_status == "pending_approval" and landlord_target and landlord_target.id != actor.id:
            notify_user(
                session,
                user=landlord_target,
                category="property_review",
                title="Approve landlord listing link",
                body=f"{actor.name} requested to link you as landlord on {prop.title}.",
                target_route="/studio/properties",
                send_push=True,
                send_email=True,
                metadata={"property_id": prop.id},
            )
        if prop.agent_link_status == "pending_approval" and agent_target and agent_target.id != actor.id:
            notify_user(
                session,
                user=agent_target,
                category="property_review",
                title="Approve agent listing assignment",
                body=f"{actor.name} requested to assign you as the licensed agent on {prop.title}.",
                target_route="/studio/properties",
                send_push=True,
                send_email=True,
                metadata={"property_id": prop.id},
            )
        session.commit()
        session.refresh(prop)
        return prop

    # Direct update for drafts, changes_requested, rejected, pending_review, or admin edits
    landlord_changed = "landlord_id" in data and data["landlord_id"] != prop.landlord_id
    agent_changed = "agent_id" in data and data["agent_id"] != prop.agent_id
    location_changed = any(k in data for k in ("state", "area"))
    coords_provided = "latitude" in data or "longitude" in data
    published_loc_changed = any(k in data for k in ("state", "city", "area", "latitude", "longitude"))

    for field, value in data.items():
        setattr(prop, field, value)

    if landlord_changed:
        if not prop.landlord_id:
            prop.landlord_link_status = "none"
            prop.landlord_link_requested_by_id = None
            prop.landlord_link_decided_at = None
        elif actor.role in {"admin", "landlord"} or prop.landlord_id == actor.id:
            prop.landlord_link_status = "approved"
            prop.landlord_link_decided_at = now
        else:
            prop.landlord_link_status = "pending_approval"
            prop.landlord_link_requested_by_id = actor.id
            prop.landlord_link_decided_at = None
            if landlord_target and landlord_target.id != actor.id:
                notify_user(
                    session,
                    user=landlord_target,
                    category="property_review",
                    title="Approve landlord listing link",
                    body=f"{actor.name} requested to link you as landlord on {prop.title}.",
                    target_route="/studio/properties",
                    send_push=True,
                    send_email=True,
                    metadata={"property_id": prop.id},
                )

    if agent_changed:
        if not prop.agent_id:
            prop.agent_link_status = "none"
            prop.agent_link_requested_by_id = None
            prop.agent_link_decided_at = None
        elif actor.role in {"admin", "agent"} or prop.agent_id == actor.id:
            prop.agent_link_status = "approved"
            prop.agent_link_decided_at = now
        else:
            prop.agent_link_status = "pending_approval"
            prop.agent_link_requested_by_id = actor.id
            prop.agent_link_decided_at = None
            if agent_target and agent_target.id != actor.id:
                notify_user(
                    session,
                    user=agent_target,
                    category="property_review",
                    title="Approve agent listing assignment",
                    body=f"{actor.name} requested to assign you as the licensed agent on {prop.title}.",
                    target_route="/studio/properties",
                    send_push=True,
                    send_email=True,
                    metadata={"property_id": prop.id},
                )

    if not prop.city:
        prop.city = prop.area or prop.state

    if location_changed and not coords_provided:
        coords = resolve_coordinates_for_place(session, prop.state, prop.area)
        if coords:
            prop.latitude, prop.longitude = coords

    if prop.title_document_url and prop.title_verification_status == "unverified":
        prop.title_verification_status = "pending"

    if prop.status == "draft" and prop.draft_expires_at is None:
        prop.draft_expires_at = now + timedelta(days=30)

    prop.updated_at = now

    if prop.status == "published" and published_loc_changed:
        upsert_location_from_property(session, prop)

    session.add(prop)
    session.commit()
    session.refresh(prop)
    return prop


def extend_property_draft(session: Session, actor: User, prop: Property) -> Property:
    if not user_owns_or_linked(actor, prop):
        raise HTTPException(status_code=403, detail="You cannot extend this draft")
    if prop.status not in {"draft", "changes_requested"}:
        raise HTTPException(status_code=400, detail="Only draft or changes-requested listings can be extended")
    now = utc_now()
    base = prop.draft_expires_at if prop.draft_expires_at and prop.draft_expires_at > now else now
    prop.draft_expires_at = base + timedelta(days=30)
    prop.updated_at = now
    session.add(prop)
    session.commit()
    session.refresh(prop)
    return prop


def respond_to_agent_link(
    session: Session,
    actor: User,
    prop: Property,
    payload: AgentLinkDecisionRequest,
) -> Property:
    if actor.role != "admin" and prop.agent_id != actor.id:
        raise HTTPException(
            status_code=403,
            detail="Only the named licensed agent or admin can respond to this assignment request",
        )
    if prop.agent_link_status != "pending_approval":
        raise HTTPException(
            status_code=400,
            detail="This property does not have a pending agent assignment request",
        )

    now = utc_now()
    requester = session.get(User, prop.agent_link_requested_by_id or prop.landlord_id or prop.created_by_id)
    if payload.decision == "approve":
        prop.agent_link_status = "approved"
        prop.agent_link_decided_at = now
        note = payload.notes.strip() or f"Agent {actor.name} accepted listing assignment on {prop.title}."
        _log_review(session, prop.id, actor.id, prop.status, prop.status, note)
        if requester and requester.id != actor.id:
            notify_user(
                session,
                user=requester,
                category="property_review",
                title="Agent assignment accepted",
                body=f"{actor.name} accepted representing {prop.title}.",
                target_route=f"/studio/properties/{prop.id}/edit",
                send_push=True,
                send_email=False,
                metadata={"property_id": prop.id},
            )
    else:
        prop.agent_link_status = "rejected"
        prop.agent_link_decided_at = now
        prop.agent_id = None
        note = payload.notes.strip() or f"Agent {actor.name} declined listing assignment."
        _log_review(session, prop.id, actor.id, prop.status, prop.status, note)
        if requester and requester.id != actor.id:
            notify_user(
                session,
                user=requester,
                category="property_review",
                title="Agent assignment declined",
                body=f"{actor.name} declined the agent assignment on {prop.title}: {note}",
                target_route=f"/studio/properties/{prop.id}/edit",
                send_push=True,
                send_email=True,
                metadata={"property_id": prop.id},
            )

    prop.updated_at = now
    session.add(prop)
    session.commit()
    session.refresh(prop)
    return prop


def respond_to_landlord_link(
    session: Session,
    actor: User,
    prop: Property,
    payload: LandlordLinkDecisionRequest,
) -> Property:
    if actor.role != "admin" and prop.landlord_id != actor.id:
        raise HTTPException(status_code=403, detail="Only the named landlord or admin can respond to this link request")
    if prop.landlord_link_status != "pending_approval":
        raise HTTPException(status_code=400, detail="This property does not have a pending landlord link request")

    now = utc_now()
    requester = session.get(User, prop.landlord_link_requested_by_id or prop.agent_id or prop.created_by_id)
    if payload.decision == "approve":
        prop.landlord_link_status = "approved"
        prop.landlord_link_decided_at = now
        note = payload.notes.strip() or f"Landlord {actor.name} approved linking to {prop.title}."
        _log_review(session, prop.id, actor.id, prop.status, prop.status, note)
        if requester and requester.id != actor.id:
            notify_user(
                session,
                user=requester,
                category="property_review",
                title="Landlord link approved",
                body=f"{actor.name} approved the landlord link on {prop.title}.",
                target_route=f"/studio/properties/{prop.id}/edit",
                send_push=True,
                send_email=False,
                metadata={"property_id": prop.id},
            )
    else:
        prop.landlord_link_status = "rejected"
        prop.landlord_link_decided_at = now
        prop.landlord_id = None
        note = payload.notes.strip() or f"Landlord {actor.name} declined the link request."
        _log_review(session, prop.id, actor.id, prop.status, prop.status, note)
        if requester and requester.id != actor.id:
            notify_user(
                session,
                user=requester,
                category="property_review",
                title="Landlord link declined",
                body=f"{actor.name} declined the landlord link on {prop.title}: {note}",
                target_route=f"/studio/properties/{prop.id}/edit",
                send_push=True,
                send_email=True,
                metadata={"property_id": prop.id},
            )

    prop.updated_at = now
    session.add(prop)
    session.commit()
    session.refresh(prop)
    return prop


def respond_to_agent_link(
    session: Session,
    actor: User,
    prop: Property,
    payload: AgentLinkDecisionRequest,
) -> Property:
    if actor.role != "admin" and prop.agent_id != actor.id:
        raise HTTPException(
            status_code=403,
            detail="Only the named licensed agent or admin can respond to this assignment request",
        )
    if prop.agent_link_status != "pending_approval":
        raise HTTPException(
            status_code=400,
            detail="This property does not have a pending agent assignment request",
        )

    now = utc_now()
    requester = session.get(User, prop.agent_link_requested_by_id or prop.landlord_id or prop.created_by_id)
    if payload.decision == "approve":
        prop.agent_link_status = "approved"
        prop.agent_link_decided_at = now
        note = payload.notes.strip() or f"Agent {actor.name} accepted listing assignment on {prop.title}."
        _log_review(session, prop.id, actor.id, prop.status, prop.status, note)
        if requester and requester.id != actor.id:
            notify_user(
                session,
                user=requester,
                category="property_review",
                title="Agent assignment accepted",
                body=f"{actor.name} accepted representing {prop.title}.",
                target_route=f"/studio/properties/{prop.id}/edit",
                send_push=True,
                send_email=False,
                metadata={"property_id": prop.id},
            )
    else:
        prop.agent_link_status = "rejected"
        prop.agent_link_decided_at = now
        prop.agent_id = None
        note = payload.notes.strip() or f"Agent {actor.name} declined listing assignment."
        _log_review(session, prop.id, actor.id, prop.status, prop.status, note)
        if requester and requester.id != actor.id:
            notify_user(
                session,
                user=requester,
                category="property_review",
                title="Agent assignment declined",
                body=f"{actor.name} declined the agent assignment on {prop.title}: {note}",
                target_route=f"/studio/properties/{prop.id}/edit",
                send_push=True,
                send_email=True,
                metadata={"property_id": prop.id},
            )

    prop.updated_at = now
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
    if prop.status == "rejected":
        raise HTTPException(
            status_code=400,
            detail="Rejected listings cannot be resubmitted directly. Ask an admin to reopen it or create a new listing.",
        )
    if prop.status not in {"draft", "changes_requested"}:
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
    prop.draft_expires_at = None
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
    reviewing_pending_edit = bool(prop.has_pending_edit and prop.status in {"published", "reserved"})

    if reviewing_pending_edit:
        if payload.decision == "approve":
            staged = dict(prop.pending_edit_json or {})
            for field, value in staged.items():
                if hasattr(prop, field):
                    setattr(prop, field, value)
            if not prop.city:
                prop.city = prop.area or prop.state
            if any(k in staged for k in ("state", "area")) and not any(k in staged for k in ("latitude", "longitude")):
                coords = resolve_coordinates_for_place(session, prop.state, prop.area)
                if coords:
                    prop.latitude, prop.longitude = coords
            fee_recalc = compute_property_fees(prop)
            prop.agency_fee_ngn = fee_recalc["agency_fee_ngn"]
            prop.legal_fee_ngn = fee_recalc["legal_fee_ngn"]
            prop.caution_fee_ngn = fee_recalc["caution_fee_ngn"]
            prop.service_charge_ngn = fee_recalc["service_charge_ngn"]
            upsert_location_from_property(session, prop)
        prop.has_pending_edit = False
        prop.pending_edit_json = None
        next_status = prop.status
    else:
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

    if not reviewing_pending_edit:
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
        if reviewing_pending_edit:
            title = "Live listing edits approved" if payload.decision == "approve" else "Pending listing edits declined"
            body = (
                f"Your updates to {prop.title} are now live."
                if payload.decision == "approve"
                else f"Pending edits on {prop.title} were not applied: {payload.notes.strip()}"
            )
            route = f"/properties/{prop.slug}" if payload.decision == "approve" else f"/studio/properties/{prop.id}/edit"
        else:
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
            title = title_map[payload.decision]
            body = body_map[payload.decision]
            route = f"/studio/properties/{prop.id}/edit" if payload.decision != "approve" else f"/properties/{prop.slug}"
        notify_user(
            session,
            user=uploader,
            category="property_review",
            title=title,
            body=body,
            target_route=route,
            send_push=True,
            send_email=False,
            metadata={"property_id": prop.id, "decision": payload.decision},
        )

    if next_status == "published" and not reviewing_pending_edit:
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
    if prop.status not in {"suspended", "rejected"}:
        raise HTTPException(status_code=400, detail="Only suspended or rejected properties can be restored")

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
