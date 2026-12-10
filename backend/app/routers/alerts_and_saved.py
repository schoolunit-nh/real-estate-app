from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from ..database import get_session
from ..models.customer_features import SavedProperty, SearchAlert
from ..models.property import Property
from ..models.user import User
from ..rbac import get_current_user
from ..schemas.property import SavedPropertyRead, SearchAlertCreate, SearchAlertRead
from ..security import new_id, utc_now
from ..services.hydrators import hydrate_properties
from ..services.notifications import notify_user

router = APIRouter(prefix="/api", tags=["customer-features"])
MAX_ALERTS_PER_USER = 20


def _property_matches_alert(prop: Property, filters: dict) -> bool:
    if not filters:
        return True
    lt = filters.get("listing_type")
    if lt and prop.listing_type != lt:
        return False
    pt = filters.get("property_type")
    if pt and prop.property_type != pt:
        return False
    st = filters.get("state")
    if st and prop.state.lower() != str(st).strip().lower():
        return False
    ct = filters.get("city")
    if ct and prop.city.lower() != str(ct).strip().lower():
        return False
    ar = filters.get("area")
    if ar and prop.area.lower() != str(ar).strip().lower():
        return False
    if filters.get("bedrooms") is not None:
        try:
            if prop.bedrooms < int(filters["bedrooms"]):
                return False
        except (TypeError, ValueError):
            pass
    if filters.get("min_price") is not None:
        try:
            if prop.price_ngn < int(filters["min_price"]):
                return False
        except (TypeError, ValueError):
            pass
    if filters.get("max_price") is not None:
        try:
            if prop.price_ngn > int(filters["max_price"]):
                return False
        except (TypeError, ValueError):
            pass
    return True


def match_search_alerts_for_property(session: Session, prop: Property) -> int:
    """Notify users whose active SearchAlerts match a newly published property."""
    if prop.status != "published":
        return 0
    alerts = session.exec(
        select(SearchAlert).where(SearchAlert.is_active == True)  # noqa: E712
    ).all()
    if not alerts:
        return 0
    matched = 0
    now = utc_now()
    for alert in alerts:
        if not _property_matches_alert(prop, alert.filters_json or {}):
            continue
        user = session.get(User, alert.user_id)
        if not user or not user.is_active or user.is_suspended:
            continue
        alert.last_matched_at = now
        session.add(alert)
        notify_user(
            session,
            user=user,
            category="search_alert",
            title=f"New match for \"{alert.label}\"",
            body=f"{prop.title} in {prop.area or prop.city}, {prop.state} just published at ₦{prop.price_ngn:,}.",
            target_route=f"/properties/{prop.slug}",
            send_push=True,
            send_email=True,
            metadata={"alert_id": alert.id, "property_id": prop.id},
        )
        matched += 1
    return matched


@router.get("/saved-properties", response_model=List[SavedPropertyRead])
def list_saved_properties(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    saved_rows = session.exec(
        select(SavedProperty)
        .where(SavedProperty.user_id == user.id)
        .order_by(SavedProperty.created_at.desc())
    ).all()
    if not saved_rows:
        return []
    prop_ids = [r.property_id for r in saved_rows]
    props = session.exec(select(Property).where(Property.id.in_(prop_ids))).all()
    hydrated = {p.id: p for p in hydrate_properties(session, props, current_user_id=user.id)}
    result: List[SavedPropertyRead] = []
    for row in saved_rows:
        if row.property_id in hydrated:
            result.append(
                SavedPropertyRead(
                    id=row.id,
                    property_id=row.property_id,
                    created_at=row.created_at,
                    property=hydrated[row.property_id],
                )
            )
    return result


@router.post("/saved-properties/{property_id}", response_model=SavedPropertyRead, status_code=201)
def save_property(
    property_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="Only published listings can be saved")
    existing = session.exec(
        select(SavedProperty).where(
            SavedProperty.user_id == user.id,
            SavedProperty.property_id == property_id,
        )
    ).first()
    if not existing:
        existing = SavedProperty(id=new_id(), user_id=user.id, property_id=property_id)
        session.add(existing)
        session.commit()
        session.refresh(existing)
    hydrated = hydrate_properties(session, [prop], current_user_id=user.id)[0]
    return SavedPropertyRead(
        id=existing.id,
        property_id=existing.property_id,
        created_at=existing.created_at,
        property=hydrated,
    )


@router.delete("/saved-properties/{property_id}", status_code=204)
def unsave_property(
    property_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    existing = session.exec(
        select(SavedProperty).where(
            SavedProperty.user_id == user.id,
            SavedProperty.property_id == property_id,
        )
    ).first()
    if existing:
        session.delete(existing)
        session.commit()
    return None


def _to_alert_read(alert: SearchAlert) -> SearchAlertRead:
    return SearchAlertRead(
        id=alert.id,
        user_id=alert.user_id,
        label=alert.label,
        filters=alert.filters_json or {},
        is_active=alert.is_active,
        last_matched_at=alert.last_matched_at,
        created_at=alert.created_at,
    )


@router.get("/alerts", response_model=List[SearchAlertRead])
def list_search_alerts(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(SearchAlert)
        .where(SearchAlert.user_id == user.id)
        .order_by(SearchAlert.created_at.desc())
    ).all()
    return [_to_alert_read(a) for a in rows]


@router.post("/alerts", response_model=SearchAlertRead, status_code=201)
def create_search_alert(
    payload: SearchAlertCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    existing_count = len(
        session.exec(select(SearchAlert.id).where(SearchAlert.user_id == user.id)).all()
    )
    if existing_count >= MAX_ALERTS_PER_USER:
        raise HTTPException(
            status_code=400,
            detail=f"You can watch up to {MAX_ALERTS_PER_USER} active search alerts. Delete an older alert first.",
        )

    clean_filters = {
        k: v for k, v in (payload.filters or {}).items() if v is not None and v != ""
    }
    for num_key in ("max_price", "min_price", "bedrooms"):
        if num_key in clean_filters:
            try:
                clean_filters[num_key] = int(clean_filters[num_key])
            except (TypeError, ValueError) as exc:
                raise HTTPException(
                    status_code=422,
                    detail=f"Invalid numeric value for '{num_key}'",
                ) from exc
            if clean_filters[num_key] < 0:
                raise HTTPException(status_code=422, detail=f"'{num_key}' cannot be negative")

    label = payload.label.strip()
    if not label:
        parts = []
        if clean_filters.get("listing_type"):
            parts.append(str(clean_filters["listing_type"]).replace("_", " ").title())
        if clean_filters.get("property_type"):
            parts.append(str(clean_filters["property_type"]).replace("_", " ").title())
        if clean_filters.get("area"):
            parts.append(f"in {clean_filters['area']}")
        elif clean_filters.get("city"):
            parts.append(f"in {clean_filters['city']}")
        elif clean_filters.get("state"):
            parts.append(f"in {clean_filters['state']}")
        if clean_filters.get("max_price"):
            parts.append(f"up to ₦{clean_filters['max_price']:,}")
        label = " ".join(parts) or "Saved property search"

    alert = SearchAlert(
        id=new_id(),
        user_id=user.id,
        label=label,
        filters_json=clean_filters,
        is_active=True,
    )
    session.add(alert)
    notify_user(
        session,
        user=user,
        category="search_alert",
        title="Search alert confirmed",
        body=f"We're watching \"{label}\" and will notify you the moment a matching listing appears.",
        target_route="/account",
        send_push=True,
        send_email=True,
        metadata={"alert_id": alert.id},
    )
    session.commit()
    session.refresh(alert)
    return _to_alert_read(alert)


@router.delete("/alerts/{alert_id}", status_code=204)
def delete_search_alert(
    alert_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    alert = session.get(SearchAlert, alert_id)
    if not alert:
        raise HTTPException(status_code=404, detail="Search alert not found")
    if alert.user_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="Not authorized to delete this alert")
    session.delete(alert)
    session.commit()
    return None
