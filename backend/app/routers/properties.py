from collections import Counter
from statistics import median
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, or_, select

from ..database import get_session
from ..models.analytics import PropertyFunnelEvent
from ..models.chat import InquiryThread
from ..models.customer_features import SavedProperty, SearchAlert, UserSearchHistory
from ..models.deal import Inspection, Offer, Transaction
from ..models.location import Location
from ..models.property import Property, PropertyReviewLog
from ..models.review import Review, ReviewPromptState
from ..models.user import User
from ..rbac import get_optional_user, has_permission, require_permission
from ..schemas.property import (
    ActiveMarketRead,
    AgentLinkDecisionRequest,
    AreaSuggestion,
    ClosestOptionsBundle,
    HigherPriceOption,
    InferredLocation,
    LandlordLinkDecisionRequest,
    NearbyAreaOption,
    PropertyCreate,
    PropertyDetailRead,
    PropertyRead,
    PropertyRestoreRequest,
    PropertyReviewRequest,
    PropertySearchResponse,
    PropertySuspendRequest,
    PropertyUpdate,
    RecommendationsResponse,
    RelaxedFilterOption,
    TypicalPriceRange,
)
from ..security import new_id, utc_now
from ..services.hydrators import hydrate_properties, hydrate_property_detail, load_users_map
from ..services.nigeria_locations import (
    AREA_COORDINATES,
    build_live_catalog_payload,
    canonical_area_name,
    find_nearest_area,
    get_nearby_areas,
    haversine_km,
    infer_location_from_text,
    is_known_area,
    suggest_closest_areas,
)
from ..services.property_pipeline import (
    create_property_draft,
    extend_property_draft,
    respond_to_agent_link,
    respond_to_landlord_link,
    restore_property,
    review_property,
    submit_property_for_review,
    suspend_property,
    update_property_listing,
    user_owns_or_linked,
)

router = APIRouter(prefix="/api/properties", tags=["properties"])


def _apply_property_filters(
    stmt,
    *,
    listing_type: Optional[str] = None,
    property_type: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    area: Optional[str] = None,
    min_price: Optional[int] = None,
    max_price: Optional[int] = None,
    bedrooms: Optional[int] = None,
    furnishing: Optional[str] = None,
    title_verified: Optional[bool] = None,
    featured_only: bool = False,
    q: Optional[str] = None,
    sort: str = "newest",
):
    if listing_type:
        stmt = stmt.where(Property.listing_type == listing_type)
    if property_type:
        stmt = stmt.where(Property.property_type == property_type)
    if state:
        stmt = stmt.where(Property.state == state)
    if city:
        stmt = stmt.where(Property.city == city)
    if area:
        stmt = stmt.where(Property.area.ilike(area.strip()))
    if min_price is not None:
        stmt = stmt.where(Property.price_ngn >= min_price)
    if max_price is not None:
        stmt = stmt.where(Property.price_ngn <= max_price)
    if bedrooms is not None and bedrooms > 0:
        stmt = stmt.where(Property.bedrooms >= bedrooms)
    if furnishing:
        stmt = stmt.where(Property.furnishing == furnishing)
    if title_verified is True:
        stmt = stmt.where(Property.title_verified == True)  # noqa: E712
    if featured_only:
        stmt = stmt.where(Property.is_featured == True)  # noqa: E712
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Property.title.ilike(pattern),
                Property.area.ilike(pattern),
                Property.city.ilike(pattern),
                Property.state.ilike(pattern),
                Property.summary.ilike(pattern),
            )
        )

    if sort == "price_asc":
        stmt = stmt.order_by(Property.price_ngn.asc())
    elif sort == "price_desc":
        stmt = stmt.order_by(Property.price_ngn.desc())
    elif sort == "popular":
        stmt = stmt.order_by(Property.views_count.desc())
    else:
        stmt = stmt.order_by(Property.published_at.desc(), Property.created_at.desc())
    return stmt


def _effective_coords(prop: Property) -> Optional[tuple[float, float]]:
    if prop.latitude is not None and prop.longitude is not None:
        return (prop.latitude, prop.longitude)
    if prop.area and prop.area in AREA_COORDINATES:
        return AREA_COORDINATES[prop.area]
    return None


def _apply_ranking_penalty_order(session: Session, props: List[Property]) -> List[Property]:
    """Demote listings whose primary host has an Ops ranking_penalty while keeping relative order."""
    if not props:
        return props
    host_ids = {p.agent_id or p.landlord_id or p.created_by_id for p in props}
    users = load_users_map(session, host_ids)
    if not any(u.ranking_penalty > 0 for u in users.values()):
        return props
    return sorted(
        props,
        key=lambda p: users.get(p.agent_id or p.landlord_id or p.created_by_id).ranking_penalty
        if (p.agent_id or p.landlord_id or p.created_by_id) in users
        else 0,
    )


@router.get("/search", response_model=PropertySearchResponse)
def search_public_properties(
    listing_type: Optional[str] = None,
    property_type: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    area: Optional[str] = None,
    min_price: Optional[int] = Query(default=None, ge=0),
    max_price: Optional[int] = Query(default=None, ge=0),
    bedrooms: Optional[int] = Query(default=None, ge=0),
    furnishing: Optional[str] = None,
    title_verified: Optional[bool] = None,
    featured_only: bool = False,
    q: Optional[str] = None,
    sort: str = "newest",
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    radius_km: Optional[float] = Query(default=None, gt=0, le=200),
    place_label: Optional[str] = None,
    ne_lat: Optional[float] = None,
    ne_lng: Optional[float] = None,
    sw_lat: Optional[float] = None,
    sw_lng: Optional[float] = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=16, ge=1, le=100),
    current_user: Optional[User] = Depends(get_optional_user),
    session: Session = Depends(get_session),
):
    """Enhanced customer search with radius & map-bounds geo search, backwards price-swap, fuzzy area suggestions, and zero-match Closest Options."""
    price_swapped = False
    eff_min = min_price
    eff_max = max_price
    if eff_min is not None and eff_max is not None and eff_min > eff_max:
        eff_min, eff_max = eff_max, eff_min
        price_swapped = True

    has_bounds = all(v is not None for v in (ne_lat, ne_lng, sw_lat, sw_lng))
    has_geo_center = lat is not None and lng is not None
    eff_radius = radius_km or 8.0

    area_not_found = False
    area_suggestions: List[AreaSuggestion] = []
    effective_area = area.strip() if area else None
    if effective_area and not has_geo_center and not has_bounds:
        if is_known_area(effective_area):
            effective_area = canonical_area_name(effective_area)
        else:
            db_area = session.exec(
                select(Location).where(
                    Location.level != "state",
                    Location.name.ilike(effective_area),
                )
            ).first()
            if db_area:
                effective_area = db_area.name
            else:
                area_not_found = True
                area_suggestions = [
                    AreaSuggestion(**s) for s in suggest_closest_areas(effective_area, limit=5)
                ]

    stmt = select(Property).where(Property.status.in_(["published", "reserved"]))
    stmt = _apply_property_filters(
        stmt,
        listing_type=listing_type,
        property_type=property_type,
        state=None if (has_geo_center or has_bounds) else state,
        city=None if (has_geo_center or has_bounds) else city,
        area=None if (has_geo_center or has_bounds) else effective_area,
        min_price=eff_min,
        max_price=eff_max,
        bedrooms=bedrooms,
        furnishing=furnishing,
        title_verified=title_verified,
        featured_only=featured_only,
        q=q,
        sort="newest" if sort == "nearest" else sort,
    )
    props = session.exec(stmt).all()

    if has_bounds:
        min_lat, max_lat = min(sw_lat, ne_lat), max(sw_lat, ne_lat)  # type: ignore[arg-type]
        min_lng, max_lng = min(sw_lng, ne_lng), max(sw_lng, ne_lng)  # type: ignore[arg-type]
        bounded: List[Property] = []
        for p in props:
            coords = _effective_coords(p)
            if coords and min_lat <= coords[0] <= max_lat and min_lng <= coords[1] <= max_lng:
                bounded.append(p)
        props = bounded
    elif has_geo_center:
        with_dist: List[tuple[float, Property]] = []
        for p in props:
            coords = _effective_coords(p)
            if not coords:
                continue
            d_km = haversine_km(lat, lng, coords[0], coords[1])  # type: ignore[arg-type]
            if d_km <= eff_radius:
                with_dist.append((d_km, p))
        if sort in {"nearest", "newest"}:
            with_dist.sort(key=lambda pair: pair[0])
        props = [pair[1] for pair in with_dist]
    elif sort == "newest":
        props = _apply_ranking_penalty_order(session, props)

    uid = current_user.id if current_user else None

    if current_user and page == 1 and any([effective_area, city, state, q, listing_type, place_label]):
        try:
            session.add(
                UserSearchHistory(
                    id=new_id(),
                    user_id=current_user.id,
                    state=state,
                    city=city,
                    area=effective_area,
                    listing_type=listing_type,
                    max_price=eff_max,
                    query_text=(place_label or q or "").strip(),
                )
            )
            session.commit()
        except Exception:
            session.rollback()

    total = len(props)
    start = (page - 1) * page_size
    end = start + page_size
    page_props = props[start:end]
    has_more = end < total
    hydrated_items = hydrate_properties(session, page_props, current_user_id=uid)

    if total > 0:
        return PropertySearchResponse(
            items=hydrated_items,
            total=total,
            page=page,
            page_size=page_size,
            has_more=has_more,
            price_swapped=price_swapped,
            effective_min_price=eff_min,
            effective_max_price=eff_max,
            area_not_found=area_not_found,
            area_suggestions=area_suggestions,
            geo_radius_km=eff_radius if has_geo_center else None,
            geo_label=place_label if has_geo_center else None,
            closest_options=None,
        )

    # Zero exact matches -> build Closest Options ("Never a dead end")
    higher_price_opts: List[HigherPriceOption] = []
    if eff_max is not None and eff_max > 0:
        hp_stmt = select(Property).where(
            Property.status.in_(["published", "reserved"]),
            Property.price_ngn > eff_max,
            Property.price_ngn <= int(eff_max * 1.5),
        )
        hp_stmt = _apply_property_filters(
            hp_stmt,
            listing_type=listing_type,
            property_type=property_type,
            state=state,
            city=city,
            area=effective_area if not area_not_found else None,
            bedrooms=bedrooms,
            furnishing=furnishing,
            title_verified=title_verified,
            sort="price_asc",
        )
        hp_rows = session.exec(hp_stmt).all()[:4]
        for h_prop in hydrate_properties(session, hp_rows, current_user_id=uid):
            gap = h_prop.price_ngn - eff_max
            gap_pct = round((gap / eff_max) * 100, 1)
            higher_price_opts.append(
                HigherPriceOption(property=h_prop, price_gap_ngn=gap, price_gap_pct=gap_pct)
            )

    nearby_area_opts: List[NearbyAreaOption] = []
    origin_area = effective_area if effective_area and not area_not_found else None
    if has_geo_center:
        expanded_radius = min(max(eff_radius * 3.0, 12.0), 35.0)
        exp_stmt = select(Property).where(Property.status.in_(["published", "reserved"]))
        exp_stmt = _apply_property_filters(
            exp_stmt,
            listing_type=listing_type,
            property_type=property_type,
            min_price=eff_min,
            max_price=eff_max,
            bedrooms=bedrooms,
            furnishing=furnishing,
            title_verified=title_verified,
            sort="newest",
        )
        exp_candidates: List[tuple[float, Property]] = []
        for p in session.exec(exp_stmt).all():
            coords = _effective_coords(p)
            if not coords:
                continue
            d_km = haversine_km(lat, lng, coords[0], coords[1])  # type: ignore[arg-type]
            if eff_radius < d_km <= expanded_radius:
                exp_candidates.append((d_km, p))
        exp_candidates.sort(key=lambda pair: pair[0])
        top_exp = exp_candidates[:4]
        hydrated_exp = hydrate_properties(
            session, [pair[1] for pair in top_exp], current_user_id=uid
        )
        for (d_km, _), n_prop in zip(top_exp, hydrated_exp):
            travel_mins = max(5, int(round((d_km / 22.0) * 60)))
            nearby_area_opts.append(
                NearbyAreaOption(
                    property=n_prop,
                    from_area=place_label or "selected location",
                    distance_km=round(d_km, 1),
                    travel_time_mins=travel_mins,
                )
            )
    elif origin_area:
        neighbors = get_nearby_areas(origin_area, limit=5)
        neighbor_map = {n["area"]: n for n in neighbors}
        if neighbor_map:
            nb_stmt = select(Property).where(
                Property.status.in_(["published", "reserved"]),
                Property.area.in_(list(neighbor_map.keys())),
            )
            nb_stmt = _apply_property_filters(
                nb_stmt,
                listing_type=listing_type,
                property_type=property_type,
                min_price=eff_min,
                max_price=eff_max,
                bedrooms=bedrooms,
                furnishing=furnishing,
                title_verified=title_verified,
                sort="price_asc",
            )
            nb_rows = session.exec(nb_stmt).all()[:4]
            for n_prop in hydrate_properties(session, nb_rows, current_user_id=uid):
                meta = neighbor_map.get(n_prop.area, {"distance_km": 5.0, "travel_time_mins": 15})
                nearby_area_opts.append(
                    NearbyAreaOption(
                        property=n_prop,
                        from_area=origin_area,
                        distance_km=meta["distance_km"],
                        travel_time_mins=meta["travel_time_mins"],
                    )
                )

    relaxed_opt: Optional[RelaxedFilterOption] = None
    relax_candidates = []
    if bedrooms and bedrooms > 0:
        relax_candidates.append(
            ("bedrooms", f"Relaxed bedrooms filter (showing any bedrooms instead of {bedrooms}+)")
        )
    if property_type:
        relax_candidates.append(
            (
                "property_type",
                f"Relaxed property type (showing all types instead of {property_type.replace('_', ' ')})",
            )
        )
    if listing_type:
        relax_candidates.append(
            (
                "listing_type",
                f"Relaxed category (showing all categories instead of {listing_type.replace('_', ' ')})",
            )
        )
    for field_name, label in relax_candidates:
        r_stmt = select(Property).where(Property.status.in_(["published", "reserved"]))
        r_stmt = _apply_property_filters(
            r_stmt,
            listing_type=None if field_name == "listing_type" else listing_type,
            property_type=None if field_name == "property_type" else property_type,
            state=state,
            city=city,
            area=effective_area if not area_not_found else None,
            min_price=eff_min,
            max_price=eff_max,
            bedrooms=None if field_name == "bedrooms" else bedrooms,
            furnishing=furnishing,
            title_verified=title_verified,
            sort=sort,
        )
        r_rows = session.exec(r_stmt).all()[:4]
        if r_rows:
            relaxed_opt = RelaxedFilterOption(
                relaxed_field=field_name,
                relaxed_label=label,
                items=hydrate_properties(session, r_rows, current_user_id=uid),
            )
            break

    # Typical prices reality check for chosen area (or state/all)
    tp_stmt = select(Property.price_ngn).where(Property.status.in_(["published", "reserved"]))
    tp_label = origin_area or city or state or "Nigeria"
    if origin_area:
        tp_stmt = tp_stmt.where(Property.area == origin_area)
    elif city:
        tp_stmt = tp_stmt.where(Property.city == city)
    elif state:
        tp_stmt = tp_stmt.where(Property.state == state)
    if listing_type:
        tp_stmt = tp_stmt.where(Property.listing_type == listing_type)
    prices = [p for p in session.exec(tp_stmt).all() if p > 0]
    typical_prices: Optional[TypicalPriceRange] = None
    if prices:
        typical_prices = TypicalPriceRange(
            area=tp_label,
            listing_type=listing_type,
            min_price_ngn=int(min(prices)),
            median_price_ngn=int(median(prices)),
            max_price_ngn=int(max(prices)),
            sample_count=len(prices),
        )

    return PropertySearchResponse(
        items=[],
        total=0,
        page=page,
        page_size=page_size,
        has_more=False,
        price_swapped=price_swapped,
        effective_min_price=eff_min,
        effective_max_price=eff_max,
        area_not_found=area_not_found,
        area_suggestions=area_suggestions,
        closest_options=ClosestOptionsBundle(
            higher_price=higher_price_opts,
            nearby_areas=nearby_area_opts,
            relaxed_filter=relaxed_opt,
            typical_prices=typical_prices,
        ),
    )


@router.get("", response_model=List[PropertyRead])
def list_public_properties(
    listing_type: Optional[str] = None,
    property_type: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    area: Optional[str] = None,
    min_price: Optional[int] = Query(default=None, ge=0),
    max_price: Optional[int] = Query(default=None, ge=0),
    bedrooms: Optional[int] = Query(default=None, ge=0),
    furnishing: Optional[str] = None,
    title_verified: Optional[bool] = None,
    featured_only: bool = False,
    q: Optional[str] = None,
    sort: str = "newest",
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: Optional[User] = Depends(get_optional_user),
    session: Session = Depends(get_session),
):
    """Public marketplace endpoint returning ONLY published or reserved properties."""
    if min_price is not None and max_price is not None and min_price > max_price:
        min_price, max_price = max_price, min_price
    stmt = select(Property).where(Property.status.in_(["published", "reserved"]))
    stmt = _apply_property_filters(
        stmt,
        listing_type=listing_type,
        property_type=property_type,
        state=state,
        city=city,
        area=area,
        min_price=min_price,
        max_price=max_price,
        bedrooms=bedrooms,
        furnishing=furnishing,
        title_verified=title_verified,
        featured_only=featured_only,
        q=q,
        sort=sort,
    )
    props = session.exec(stmt).all()
    if sort == "newest":
        props = _apply_ranking_penalty_order(session, props)
    props = props[offset : offset + limit]
    return hydrate_properties(
        session,
        props,
        current_user_id=current_user.id if current_user else None,
    )


@router.get("/mine", response_model=List[PropertyRead])
def list_my_properties(
    status: Optional[str] = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
):
    stmt = select(Property).where(
        or_(
            Property.created_by_id == user.id,
            (Property.agent_id == user.id) & (Property.agent_link_status.in_(["approved", "none"])),
            (Property.landlord_id == user.id) & (Property.landlord_link_status.in_(["approved", "none"])),
        )
    )
    if status:
        stmt = stmt.where(Property.status == status)
    stmt = stmt.order_by(Property.updated_at.desc()).offset(offset).limit(limit)
    return hydrate_properties(session, session.exec(stmt).all(), include_internal=True)


@router.get("/landlord-requests/incoming", response_model=List[PropertyRead])
def list_incoming_landlord_links(
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
):
    stmt = (
        select(Property)
        .where(
            Property.landlord_id == user.id,
            Property.landlord_link_status == "pending_approval",
        )
        .order_by(Property.updated_at.desc())
    )
    return hydrate_properties(session, session.exec(stmt).all(), include_internal=True)


@router.get("/agent-requests/incoming", response_model=List[PropertyRead])
def list_incoming_agent_links(
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
):
    stmt = (
        select(Property)
        .where(
            Property.agent_id == user.id,
            Property.agent_link_status == "pending_approval",
        )
        .order_by(Property.updated_at.desc())
    )
    return hydrate_properties(session, session.exec(stmt).all(), include_internal=True)


@router.get("/admin/all", response_model=List[PropertyRead])
def list_all_properties_admin(
    status: Optional[str] = None,
    listing_type: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_permission("properties.manage_all")),
    session: Session = Depends(get_session),
):
    stmt = select(Property)
    if status:
        stmt = stmt.where(Property.status == status)
    if listing_type:
        stmt = stmt.where(Property.listing_type == listing_type)
    if q:
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(Property.title.ilike(pattern), Property.area.ilike(pattern), Property.city.ilike(pattern))
        )
    stmt = stmt.order_by(Property.updated_at.desc()).offset(offset).limit(limit)
    return hydrate_properties(session, session.exec(stmt).all(), include_internal=True)


@router.get("/admin/review-queue", response_model=List[PropertyDetailRead])
def list_review_queue(
    status: str = "pending_review",
    _: User = Depends(require_permission("properties.review")),
    session: Session = Depends(get_session),
):
    if status == "pending_review":
        stmt = (
            select(Property)
            .where(or_(Property.status == "pending_review", Property.has_pending_edit == True))  # noqa: E712
            .order_by(Property.submitted_at.asc(), Property.updated_at.asc())
        )
    else:
        stmt = select(Property).where(Property.status == status).order_by(Property.submitted_at.asc())
    props = session.exec(stmt).all()
    return [hydrate_property_detail(session, p) for p in props]


@router.get("/recommendations", response_model=RecommendationsResponse)
def get_personalized_recommendations(
    recent_area: Optional[str] = None,
    recent_state: Optional[str] = None,
    recent_listing_type: Optional[str] = None,
    lat: Optional[float] = None,
    lng: Optional[float] = None,
    limit: int = Query(default=8, ge=1, le=20),
    current_user: Optional[User] = Depends(get_optional_user),
    session: Session = Depends(get_session),
):
    """Infers customer location from account & search clues and returns tailored recommendations + live active markets."""
    published = _apply_ranking_penalty_order(
        session,
        session.exec(
            select(Property)
            .where(Property.status.in_(["published", "reserved"]))
            .order_by(Property.is_featured.desc(), Property.views_count.desc(), Property.published_at.desc())
        ).all(),
    )

    live_catalog = build_live_catalog_payload(published)
    active_markets = [ActiveMarketRead(**m) for m in live_catalog.get("active_markets", [])]

    inf_area: Optional[str] = None
    inf_state: Optional[str] = None
    source = "popular_market"
    reason_label = "Popular right now"

    # 1. Explicit client search clue / manual location override
    if recent_area or recent_state:
        inf_area = canonical_area_name(recent_area) or (recent_area.strip() if recent_area else None)
        inf_state = recent_state.strip() if recent_state else None
        if inf_area and not inf_state:
            match = next(
                (p for p in published if p.area.lower() == inf_area.lower()),
                None,
            )
            if match:
                inf_state = match.state
        source = "recent_search"
        reason_label = f"Based on your recent search in {inf_area or inf_state}"

    # 2. Signed-in user's search history
    if not inf_area and not inf_state and current_user:
        hist = session.exec(
            select(UserSearchHistory)
            .where(UserSearchHistory.user_id == current_user.id)
            .order_by(UserSearchHistory.created_at.desc())
        ).first()
        if hist and (hist.area or hist.state):
            inf_area = hist.area
            inf_state = hist.state
            if not recent_listing_type and hist.listing_type:
                recent_listing_type = hist.listing_type
            source = "recent_search"
            reason_label = f"Based on your recent search in {inf_area or inf_state}"

    # 3. Signed-in user's saved listings
    if not inf_area and not inf_state and current_user:
        saved_rows = session.exec(
            select(SavedProperty).where(SavedProperty.user_id == current_user.id)
        ).all()
        if saved_rows:
            prop_map = {p.id: p for p in published}
            area_counter: Counter[tuple[str, str]] = Counter()
            for s in saved_rows:
                sp = prop_map.get(s.property_id) or session.get(Property, s.property_id)
                if sp and (sp.area or sp.state):
                    area_counter[(sp.area, sp.state)] += 1
            if area_counter:
                (inf_area, inf_state), _ = area_counter.most_common(1)[0]
                source = "saved_listings"
                reason_label = f"Based on your saved homes in {inf_area or inf_state}"

    # 4. Signed-in user's watched search alerts
    if not inf_area and not inf_state and current_user:
        alert = session.exec(
            select(SearchAlert)
            .where(SearchAlert.user_id == current_user.id, SearchAlert.is_active == True)  # noqa: E712
            .order_by(SearchAlert.created_at.desc())
        ).first()
        if alert and alert.filters_json:
            a_area = alert.filters_json.get("area")
            a_state = alert.filters_json.get("state")
            if a_area or a_state:
                inf_area = str(a_area) if a_area else None
                inf_state = str(a_state) if a_state else None
                source = "search_alerts"
                reason_label = f"Based on your search alert in {inf_area or inf_state}"

    # 5. Signed-in user's past viewings or offers
    if not inf_area and not inf_state and current_user:
        latest_insp = session.exec(
            select(Inspection)
            .where(Inspection.customer_id == current_user.id)
            .order_by(Inspection.created_at.desc())
        ).first()
        latest_offer = session.exec(
            select(Offer)
            .where(Offer.customer_id == current_user.id)
            .order_by(Offer.created_at.desc())
        ).first()
        target_pid = (latest_insp.property_id if latest_insp else None) or (
            latest_offer.property_id if latest_offer else None
        )
        if target_pid:
            act_prop = session.get(Property, target_pid)
            if act_prop:
                inf_area = act_prop.area or None
                inf_state = act_prop.state or None
                source = "past_activity"
                reason_label = f"Based on your recent activity in {inf_area or inf_state}"

    # 6. Signed-in user's profile bio clues
    if not inf_area and not inf_state and current_user and current_user.bio:
        clue = infer_location_from_text(current_user.bio)
        if clue:
            inf_area = clue.get("area")
            inf_state = clue.get("state")
            source = "profile"
            reason_label = f"Based on your profile in {inf_area or inf_state}"

    # 7. Optional geolocation clue
    if not inf_area and not inf_state and lat is not None and lng is not None:
        nearest = find_nearest_area(lat, lng)
        if nearest:
            inf_area = nearest["area"]
            inf_state = nearest["state"]
            source = "geolocation"
            reason_label = f"Near your location in {inf_area}"

    # 8. Fallback to top active market
    if not inf_area and not inf_state:
        top_state = active_markets[0].state if active_markets else "Lagos"
        inf_state = top_state
        source = "popular_market"
        reason_label = f"Popular right now in {top_state}"

    # Build prioritized recommendation list (exact area -> nearby areas -> state -> top published)
    chosen: List[Property] = []
    seen_ids: set[str] = set()

    def _add_matches(candidates: List[Property]) -> None:
        if recent_listing_type:
            candidates = sorted(
                candidates,
                key=lambda p: (0 if p.listing_type == recent_listing_type else 1),
            )
        for p in candidates:
            if p.id not in seen_ids:
                chosen.append(p)
                seen_ids.add(p.id)
                if len(chosen) >= limit:
                    return

    if inf_area:
        _add_matches([p for p in published if p.area.lower() == inf_area.lower()])
        if len(chosen) < limit:
            nearby_names = [n["area"].lower() for n in get_nearby_areas(inf_area, limit=5)]
            _add_matches([p for p in published if p.area.lower() in nearby_names])

    if inf_state and len(chosen) < limit:
        _add_matches([p for p in published if p.state.lower() == inf_state.lower()])

    if len(chosen) < min(4, limit):
        _add_matches(published)

    uid = current_user.id if current_user else None
    return RecommendationsResponse(
        inferred_location=InferredLocation(
            area=inf_area,
            state=inf_state,
            source=source,
            reason_label=reason_label,
        ),
        recommended=hydrate_properties(session, chosen[:limit], current_user_id=uid),
        active_markets=active_markets,
    )


@router.get("/{id_or_slug}/similar", response_model=List[PropertyRead])
def get_similar_properties(
    id_or_slug: str,
    limit: int = Query(default=4, ge=1, le=12),
    current_user: Optional[User] = Depends(get_optional_user),
    session: Session = Depends(get_session),
):
    """Returns similar published properties in the same area (or nearby areas) - used when a listing is sold/removed."""
    prop = session.exec(
        select(Property).where(or_(Property.id == id_or_slug, Property.slug == id_or_slug))
    ).first()
    uid = current_user.id if current_user else None

    if not prop:
        fallback = session.exec(
            select(Property)
            .where(Property.status.in_(["published", "reserved"]))
            .order_by(Property.published_at.desc())
        ).all()[:limit]
        return hydrate_properties(session, fallback, current_user_id=uid)

    # First try same area
    same_area = session.exec(
        select(Property)
        .where(
            Property.id != prop.id,
            Property.status.in_(["published", "reserved"]),
            Property.area == prop.area,
        )
        .order_by(Property.published_at.desc())
    ).all()

    results = list(same_area)
    if len(results) < limit:
        seen_ids = {p.id for p in results} | {prop.id}
        nearby_names = [n["area"] for n in get_nearby_areas(prop.area, limit=5)]
        if nearby_names:
            nearby_rows = session.exec(
                select(Property)
                .where(
                    Property.status.in_(["published", "reserved"]),
                    Property.area.in_(nearby_names),
                )
                .order_by(Property.published_at.desc())
            ).all()
            for row in nearby_rows:
                if row.id not in seen_ids:
                    results.append(row)
                    seen_ids.add(row.id)
                    if len(results) >= limit:
                        break

    if len(results) < limit:
        seen_ids = {p.id for p in results} | {prop.id}
        state_rows = session.exec(
            select(Property)
            .where(
                Property.status.in_(["published", "reserved"]),
                Property.state == prop.state,
            )
            .order_by(Property.published_at.desc())
        ).all()
        for row in state_rows:
            if row.id not in seen_ids:
                results.append(row)
                seen_ids.add(row.id)
                if len(results) >= limit:
                    break

    return hydrate_properties(session, results[:limit], current_user_id=uid)


@router.get("/{id_or_slug}", response_model=PropertyDetailRead)
def get_property_detail(
    id_or_slug: str,
    increment_view: bool = False,
    current_user: Optional[User] = Depends(get_optional_user),
    session: Session = Depends(get_session),
):
    prop = session.exec(
        select(Property).where(or_(Property.id == id_or_slug, Property.slug == id_or_slug))
    ).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    is_privileged = current_user is not None and user_owns_or_linked(current_user, prop)
    if prop.status not in {"published", "reserved", "sold", "rented"} and not is_privileged:
        raise HTTPException(status_code=404, detail="Property not found")

    if increment_view and prop.status in {"published", "reserved"}:
        prop.views_count += 1
        session.add(prop)
        session.add(
            PropertyFunnelEvent(
                id=f"fevt-{new_id()}",
                property_id=prop.id,
                event_type="view",
                source="detail",
                viewer_id=current_user.id if current_user else None,
                created_at=utc_now(),
            )
        )
        session.commit()
        session.refresh(prop)
    return hydrate_property_detail(
        session,
        prop,
        current_user_id=current_user.id if current_user else None,
        include_internal=is_privileged,
    )


@router.post("", response_model=PropertyDetailRead, status_code=201)
def create_property(
    payload: PropertyCreate,
    user: User = Depends(require_permission("properties.create_draft")),
    session: Session = Depends(get_session),
):
    prop = create_property_draft(session, user, payload)
    return hydrate_property_detail(session, prop)


@router.patch("/{property_id}", response_model=PropertyDetailRead)
def patch_property(
    property_id: str,
    payload: PropertyUpdate,
    user: User = Depends(require_permission("properties.edit_own")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = update_property_listing(session, user, prop, payload)
    return hydrate_property_detail(session, updated)


@router.post("/{property_id}/submit", response_model=PropertyDetailRead)
def submit_property(
    property_id: str,
    user: User = Depends(require_permission("properties.submit_review")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = submit_property_for_review(session, user, prop)
    return hydrate_property_detail(session, updated)


@router.post("/{property_id}/extend-draft", response_model=PropertyDetailRead)
def extend_draft_endpoint(
    property_id: str,
    user: User = Depends(require_permission("properties.edit_own")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = extend_property_draft(session, user, prop)
    return hydrate_property_detail(session, updated)


@router.post("/{property_id}/landlord-link/respond", response_model=PropertyDetailRead)
def respond_landlord_link_endpoint(
    property_id: str,
    payload: LandlordLinkDecisionRequest,
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = respond_to_landlord_link(session, user, prop, payload)
    return hydrate_property_detail(session, updated)


@router.post("/{property_id}/agent-link/respond", response_model=PropertyDetailRead)
def respond_agent_link_endpoint(
    property_id: str,
    payload: AgentLinkDecisionRequest,
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = respond_to_agent_link(session, user, prop, payload)
    return hydrate_property_detail(session, updated)


@router.post("/{property_id}/review", response_model=PropertyDetailRead)
def admin_review_property(
    property_id: str,
    payload: PropertyReviewRequest,
    admin: User = Depends(require_permission("properties.review")),
    session: Session = Depends(get_session),
):
    if payload.decision == "approve" and not has_permission(admin.role, "properties.publish"):
        raise HTTPException(status_code=403, detail="Missing required permission(s): properties.publish")
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = review_property(session, admin, prop, payload)
    return hydrate_property_detail(session, updated)


@router.post("/{property_id}/suspend", response_model=PropertyDetailRead)
def admin_suspend_property(
    property_id: str,
    payload: PropertySuspendRequest,
    admin: User = Depends(require_permission("properties.review")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = suspend_property(session, admin, prop, payload)
    return hydrate_property_detail(session, updated)


@router.post("/{property_id}/restore", response_model=PropertyDetailRead)
def admin_restore_property(
    property_id: str,
    payload: PropertyRestoreRequest,
    admin: User = Depends(require_permission("properties.publish")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    updated = restore_property(session, admin, prop, payload)
    return hydrate_property_detail(session, updated)


@router.delete("/{property_id}", status_code=204)
def delete_property_draft(
    property_id: str,
    user: User = Depends(require_permission("properties.delete_own_draft")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if not user_owns_or_linked(user, prop):
        raise HTTPException(status_code=403, detail="Not authorized to delete this listing")
    if user.role != "admin" and prop.status not in {"draft", "rejected", "changes_requested"}:
        raise HTTPException(status_code=400, detail="Only unpublished drafts can be deleted")

    has_deal_refs = (
        session.exec(select(Transaction.id).where(Transaction.property_id == prop.id)).first()
        or session.exec(select(Offer.id).where(Offer.property_id == prop.id)).first()
        or session.exec(select(Inspection.id).where(Inspection.property_id == prop.id)).first()
        or session.exec(select(Review.id).where(Review.property_id == prop.id)).first()
        or session.exec(select(InquiryThread.id).where(InquiryThread.property_id == prop.id)).first()
    )
    if has_deal_refs:
        raise HTTPException(
            status_code=409,
            detail="Cannot delete a property with existing deals, inspections, reviews, or inquiries",
        )

    for log in session.exec(select(PropertyReviewLog).where(PropertyReviewLog.property_id == prop.id)).all():
        session.delete(log)
    for saved in session.exec(select(SavedProperty).where(SavedProperty.property_id == prop.id)).all():
        session.delete(saved)
    for prompt in session.exec(select(ReviewPromptState).where(ReviewPromptState.property_id == prop.id)).all():
        session.delete(prompt)

    session.delete(prop)
    session.commit()
    return None
