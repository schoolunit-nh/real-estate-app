from typing import Dict, Iterable, List, Optional, Set

from sqlmodel import Session, select

from ..models.customer_features import SavedProperty
from ..models.deal import Inspection, Offer, Transaction
from ..models.payment import Payment
from ..models.property import Property, PropertyReviewLog
from ..models.user import User
from ..schemas.auth import UserPublicProfile, UserSummary
from ..schemas.deal import (
    InspectionRead,
    OfferRead,
    PaymentSummaryRead,
    PropertyTiny,
    TransactionRead,
)
from ..schemas.property import PropertyDetailRead, PropertyPhoto, PropertyRead, PropertyReviewLogRead
from .nigeria_locations import AREA_COORDINATES


def _resolve_gallery(prop: Property) -> List[PropertyPhoto]:
    if prop.gallery:
        photos: List[PropertyPhoto] = []
        for item in prop.gallery:
            url = str(item.get("url") or "").strip()
            if not url:
                continue
            thumb = str(item.get("thumbnail_url") or "").strip() or url
            section = str(item.get("section") or "Other").strip() or "Other"
            caption = str(item.get("caption") or "").strip()
            photos.append(
                PropertyPhoto(
                    url=url,
                    thumbnail_url=thumb,
                    section=section,
                    caption=caption,
                )
            )
        if photos:
            return photos

    return [
        PropertyPhoto(
            url=url,
            thumbnail_url=url,
            section="Exterior" if idx == 0 else "Interior",
            caption="",
        )
        for idx, url in enumerate(prop.images or [])
        if url
    ]


def to_user_public_profile(user: Optional[User]) -> Optional[UserPublicProfile]:
    if not user:
        return None
    return UserPublicProfile(
        id=user.id,
        name=user.name,
        role=user.role,
        agency_name=user.agency_name,
        is_verified_partner=user.is_verified_partner,
        avatar_url=user.avatar_url,
    )


def to_user_summary(user: Optional[User]) -> Optional[UserSummary]:
    if not user:
        return None
    return UserSummary(
        id=user.id,
        name=user.name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        agency_name=user.agency_name,
        is_verified_partner=user.is_verified_partner,
        avatar_url=user.avatar_url,
    )


def to_property_tiny(prop: Optional[Property]) -> Optional[PropertyTiny]:
    if not prop:
        return None
    cover_image = prop.images[0] if prop.images else None
    cover_thumbnail = cover_image
    if prop.gallery:
        first = prop.gallery[0]
        cover_image = first.get("url") or cover_image
        cover_thumbnail = first.get("thumbnail_url") or cover_image
    return PropertyTiny(
        id=prop.id,
        slug=prop.slug,
        title=prop.title,
        listing_type=prop.listing_type,
        property_type=prop.property_type,
        state=prop.state,
        city=prop.city,
        area=prop.area,
        price_ngn=prop.price_ngn,
        inspection_fee_ngn=getattr(prop, "inspection_fee_ngn", 0) or 0,
        inspection_mode=getattr(prop, "inspection_mode", "optional") or "optional",
        status=prop.status,
        cover_image=cover_image,
        cover_thumbnail=cover_thumbnail,
    )


def load_users_map(session: Session, user_ids: Iterable[Optional[str]]) -> Dict[str, User]:
    ids = {uid for uid in user_ids if uid}
    if not ids:
        return {}
    rows = session.exec(select(User).where(User.id.in_(ids))).all()
    return {u.id: u for u in rows}


def load_properties_map(session: Session, prop_ids: Iterable[Optional[str]]) -> Dict[str, Property]:
    ids = {pid for pid in prop_ids if pid}
    if not ids:
        return {}
    rows = session.exec(select(Property).where(Property.id.in_(ids))).all()
    return {p.id: p for p in rows}


def build_property_read(
    prop: Property,
    users: Dict[str, User],
    saved_ids: Optional[Set[str]] = None,
    include_internal: bool = False,
) -> PropertyRead:
    total_initial = (
        prop.price_ngn
        + prop.agency_fee_ngn
        + prop.legal_fee_ngn
        + prop.caution_fee_ngn
        + prop.service_charge_ngn
    )
    lat = prop.latitude
    lng = prop.longitude
    if (lat is None or lng is None) and prop.area in AREA_COORDINATES:
        lat, lng = AREA_COORDINATES[prop.area]
    gallery = _resolve_gallery(prop)
    images = [p.url for p in gallery] if gallery else (prop.images or [])
    cover_thumbnail = gallery[0].thumbnail_url or gallery[0].url if gallery else None

    raw_ll_status = getattr(prop, "landlord_link_status", "none") or "none"
    raw_ag_status = getattr(prop, "agent_link_status", "none") or "none"
    expose_landlord = bool(prop.landlord_id) and (
        include_internal or raw_ll_status in {"approved", "none"}
    )
    expose_agent = bool(prop.agent_id) and (
        include_internal or raw_ag_status in {"approved", "none"}
    )
    effective_landlord_id = prop.landlord_id if expose_landlord else None
    effective_agent_id = prop.agent_id if expose_agent else None

    return PropertyRead(
        id=prop.id,
        slug=prop.slug,
        title=prop.title,
        summary=prop.summary,
        description=prop.description,
        listing_type=prop.listing_type,
        property_type=prop.property_type,
        price_ngn=prop.price_ngn,
        rent_period=prop.rent_period,
        agency_fee_ngn=prop.agency_fee_ngn,
        agency_fee_mode=getattr(prop, "agency_fee_mode", "fixed") or "fixed",
        agency_fee_pct=getattr(prop, "agency_fee_pct", None),
        legal_fee_ngn=prop.legal_fee_ngn,
        legal_fee_mode=getattr(prop, "legal_fee_mode", "fixed") or "fixed",
        legal_fee_pct=getattr(prop, "legal_fee_pct", None),
        caution_fee_ngn=prop.caution_fee_ngn,
        caution_fee_mode=getattr(prop, "caution_fee_mode", "fixed") or "fixed",
        caution_fee_pct=getattr(prop, "caution_fee_pct", None),
        service_charge_ngn=prop.service_charge_ngn,
        service_charge_mode=getattr(prop, "service_charge_mode", "fixed") or "fixed",
        service_charge_pct=getattr(prop, "service_charge_pct", None),
        inspection_fee_ngn=getattr(prop, "inspection_fee_ngn", 0) or 0,
        inspection_mode=getattr(prop, "inspection_mode", "optional") or "optional",
        total_initial_ngn=total_initial,
        state=prop.state,
        city=prop.city,
        area=prop.area,
        address=prop.address,
        latitude=lat,
        longitude=lng,
        bedrooms=prop.bedrooms,
        bathrooms=prop.bathrooms,
        toilets=prop.toilets,
        parking_spaces=prop.parking_spaces,
        floors=prop.floors,
        area_sqm=prop.area_sqm,
        furnishing=prop.furnishing,
        amenities=prop.amenities or [],
        images=images,
        gallery=gallery,
        cover_thumbnail=cover_thumbnail,
        title_document_type=prop.title_document_type,
        title_document_url=prop.title_document_url,
        title_verified=prop.title_verified,
        title_verification_status=(
            "verified" if prop.title_verified and prop.title_verification_status == "unverified" else prop.title_verification_status
        ),
        title_verification_notes=prop.title_verification_notes,
        listing_tier=prop.listing_tier,
        tier_payment_status=prop.tier_payment_status,
        tier_amount_ngn=prop.tier_amount_ngn,
        tier_payment_reference=prop.tier_payment_reference,
        featured_until=prop.featured_until,
        created_by_id=prop.created_by_id,
        landlord_id=effective_landlord_id,
        agent_id=effective_agent_id,
        landlord_link_status=raw_ll_status if include_internal else (raw_ll_status if expose_landlord else "none"),
        landlord_mandate_url=getattr(prop, "landlord_mandate_url", None) if include_internal else None,
        landlord_link_requested_by_id=getattr(prop, "landlord_link_requested_by_id", None) if include_internal else None,
        landlord_link_decided_at=getattr(prop, "landlord_link_decided_at", None) if include_internal else None,
        agent_link_status=raw_ag_status if include_internal else (raw_ag_status if expose_agent else "none"),
        agent_link_requested_by_id=getattr(prop, "agent_link_requested_by_id", None) if include_internal else None,
        agent_link_decided_at=getattr(prop, "agent_link_decided_at", None) if include_internal else None,
        status=prop.status,
        review_notes=prop.review_notes if include_internal else None,
        reviewed_by_id=prop.reviewed_by_id if include_internal else None,
        reviewed_at=prop.reviewed_at if include_internal else None,
        submitted_at=prop.submitted_at,
        published_at=prop.published_at,
        has_pending_edit=bool(getattr(prop, "has_pending_edit", False)) if include_internal else False,
        pending_edit_json=getattr(prop, "pending_edit_json", None) if include_internal else None,
        draft_expires_at=getattr(prop, "draft_expires_at", None) if include_internal else None,
        is_featured=prop.is_featured,
        views_count=prop.views_count,
        created_at=prop.created_at,
        updated_at=prop.updated_at,
        creator=to_user_public_profile(users.get(prop.created_by_id)),
        landlord=to_user_public_profile(users.get(effective_landlord_id) if effective_landlord_id else None),
        agent=to_user_public_profile(users.get(effective_agent_id) if effective_agent_id else None),
        is_saved=(prop.id in saved_ids) if saved_ids else False,
    )


def _load_saved_ids(session: Session, user_id: Optional[str]) -> Set[str]:
    if not user_id:
        return set()
    rows = session.exec(
        select(SavedProperty.property_id).where(SavedProperty.user_id == user_id)
    ).all()
    return set(rows)


def hydrate_properties(
    session: Session,
    props: list[Property],
    current_user_id: Optional[str] = None,
    include_internal: bool = False,
) -> list[PropertyRead]:
    uid_set = set()
    for p in props:
        uid_set.update([p.created_by_id, p.landlord_id, p.agent_id])
    users = load_users_map(session, uid_set)
    saved_ids = _load_saved_ids(session, current_user_id)
    return [build_property_read(p, users, saved_ids, include_internal=include_internal) for p in props]


def hydrate_property_detail(
    session: Session,
    prop: Property,
    current_user_id: Optional[str] = None,
    include_internal: bool = True,
) -> PropertyDetailRead:
    logs = (
        session.exec(
            select(PropertyReviewLog)
            .where(PropertyReviewLog.property_id == prop.id)
            .order_by(PropertyReviewLog.created_at.desc())
        ).all()
        if include_internal
        else []
    )
    uid_set = {prop.created_by_id, prop.landlord_id, prop.agent_id}
    uid_set.update(log.actor_id for log in logs)
    users = load_users_map(session, uid_set)
    saved_ids = _load_saved_ids(session, current_user_id)
    base = build_property_read(prop, users, saved_ids, include_internal=include_internal)
    if not include_internal:
        base.review_notes = None
    log_reads = [
        PropertyReviewLogRead(
            id=log.id,
            property_id=log.property_id,
            actor_id=log.actor_id,
            actor_name=users[log.actor_id].name if log.actor_id in users else "System",
            actor_role=users[log.actor_id].role if log.actor_id in users else "system",
            from_status=log.from_status,
            to_status=log.to_status,
            notes=log.notes,
            created_at=log.created_at,
        )
        for log in logs
    ]
    return PropertyDetailRead(**base.model_dump(), review_logs=log_reads)


def hydrate_offers(session: Session, offers: list[Offer]) -> list[OfferRead]:
    props = load_properties_map(session, (o.property_id for o in offers))
    uid_set = {o.customer_id for o in offers}
    for p in props.values():
        uid_set.update([p.landlord_id, p.agent_id])
    users = load_users_map(session, uid_set)
    return [
        OfferRead(
            id=o.id,
            property_id=o.property_id,
            customer_id=o.customer_id,
            deal_type=o.deal_type,
            offered_amount_ngn=o.offered_amount_ngn,
            agency_fee_ngn=o.agency_fee_ngn,
            legal_fee_ngn=o.legal_fee_ngn,
            caution_fee_ngn=o.caution_fee_ngn,
            service_charge_ngn=o.service_charge_ngn,
            message=o.message,
            payment_reference_note=o.payment_reference_note,
            proof_url=o.proof_url,
            status=o.status,
            marked_paid_by_id=o.marked_paid_by_id,
            counter_amount_ngn=getattr(o, "counter_amount_ngn", None),
            counter_by_id=getattr(o, "counter_by_id", None),
            counter_message=getattr(o, "counter_message", "") or "",
            counter_at=getattr(o, "counter_at", None),
            partner_confirmed_receipt=bool(getattr(o, "partner_confirmed_receipt", False)),
            partner_confirmed_receipt_at=getattr(o, "partner_confirmed_receipt_at", None),
            proof_revision_note=getattr(o, "proof_revision_note", "") or "",
            created_at=o.created_at,
            updated_at=o.updated_at,
            property=to_property_tiny(props.get(o.property_id)),
            customer=to_user_summary(users.get(o.customer_id)),
            landlord=to_user_summary(
                users.get(props[o.property_id].landlord_id)
                if o.property_id in props and props[o.property_id].landlord_id
                else None
            ),
            agent=to_user_summary(
                users.get(props[o.property_id].agent_id)
                if o.property_id in props and props[o.property_id].agent_id
                else None
            ),
        )
        for o in offers
    ]


def hydrate_transactions(session: Session, txns: list[Transaction]) -> list[TransactionRead]:
    props = load_properties_map(session, (t.property_id for t in txns))
    uid_set = set()
    for t in txns:
        uid_set.update([t.buyer_id, t.landlord_id, t.agent_id, t.confirmed_by_admin_id])
    users = load_users_map(session, uid_set)
    return [
        TransactionRead(
            id=t.id,
            reference_code=t.reference_code,
            property_id=t.property_id,
            offer_id=t.offer_id,
            buyer_id=t.buyer_id,
            landlord_id=t.landlord_id,
            agent_id=t.agent_id,
            confirmed_by_admin_id=t.confirmed_by_admin_id,
            transaction_type=t.transaction_type,
            base_amount_ngn=t.base_amount_ngn,
            agency_fee_ngn=t.agency_fee_ngn,
            legal_fee_ngn=t.legal_fee_ngn,
            caution_fee_ngn=t.caution_fee_ngn,
            service_charge_ngn=t.service_charge_ngn,
            total_paid_ngn=t.total_paid_ngn,
            payment_method=t.payment_method,
            payment_reference=t.payment_reference,
            proof_url=getattr(t, "proof_url", None),
            notes=t.notes,
            closed_at=t.closed_at,
            property=to_property_tiny(props.get(t.property_id)),
            buyer=to_user_summary(users.get(t.buyer_id)),
            landlord=to_user_summary(users.get(t.landlord_id) if t.landlord_id else None),
            agent=to_user_summary(users.get(t.agent_id) if t.agent_id else None),
            confirmed_by_admin=to_user_summary(users.get(t.confirmed_by_admin_id)),
        )
        for t in txns
    ]


def load_payments_map(session: Session, payment_ids: Iterable[Optional[str]]) -> Dict[str, Payment]:
    ids = {pid for pid in payment_ids if pid}
    if not ids:
        return {}
    rows = session.exec(select(Payment).where(Payment.id.in_(ids))).all()
    return {p.id: p for p in rows}


def to_payment_summary(payment: Optional[Payment]) -> Optional[PaymentSummaryRead]:
    if not payment:
        return None
    return PaymentSummaryRead(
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
    )


def hydrate_inspections(session: Session, items: list[Inspection]) -> list[InspectionRead]:
    props = load_properties_map(session, (i.property_id for i in items))
    payments = load_payments_map(session, (i.payment_id for i in items))
    uid_set = set()
    for i in items:
        uid_set.update([i.customer_id, i.host_id])
    users = load_users_map(session, uid_set)
    return [
        InspectionRead(
            id=i.id,
            property_id=i.property_id,
            customer_id=i.customer_id,
            host_id=i.host_id,
            scheduled_at=i.scheduled_at,
            mode=i.mode,
            status=i.status,
            notes=i.notes,
            proposed_scheduled_at=getattr(i, "proposed_scheduled_at", None),
            proposed_by_role=getattr(i, "proposed_by_role", None),
            proposal_note=getattr(i, "proposal_note", "") or "",
            customer_confirmed_at=getattr(i, "customer_confirmed_at", None),
            host_confirmed_at=getattr(i, "host_confirmed_at", None),
            response_deadline=i.response_deadline,
            accepted_at=i.accepted_at,
            payment_deadline=i.payment_deadline,
            paid_at=i.paid_at,
            expired_at=i.expired_at,
            expired_reason=i.expired_reason,
            declined_at=i.declined_at,
            decline_reason=i.decline_reason or "",
            inspection_fee_ngn=i.inspection_fee_ngn,
            platform_fee_ngn=i.platform_fee_ngn,
            total_fee_ngn=i.total_fee_ngn,
            fee_currency=i.fee_currency or "NGN",
            fee_snapshot_json=i.fee_snapshot_json or {},
            payment_id=i.payment_id,
            payment_reference=i.payment_reference,
            needs_reconciliation=bool(i.needs_reconciliation),
            cancelled_by_role=i.cancelled_by_role,
            cancellation_reason=i.cancellation_reason,
            notice_minutes=i.notice_minutes,
            is_no_show=i.is_no_show,
            priority_rebook_eligible=i.priority_rebook_eligible,
            priority_rebook_of_id=i.priority_rebook_of_id,
            follow_up_prompted=i.follow_up_prompted,
            created_at=i.created_at,
            updated_at=i.updated_at or i.created_at,
            property=to_property_tiny(props.get(i.property_id)),
            customer=to_user_summary(users.get(i.customer_id)),
            host=to_user_summary(users.get(i.host_id)),
            payment=to_payment_summary(payments.get(i.payment_id) if i.payment_id else None),
        )
        for i in items
    ]
