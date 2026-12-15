from datetime import datetime, timedelta
from typing import Any, Dict, List

from sqlmodel import Session

from ..models.property import Property
from ..models.user import User
from .anchor_data import backfill_seeded_galleries, seed_anchor_data
from .funnel_events import seed_funnel_events
from .catalog_abuja import ABUJA_SPECS
from .catalog_lagos import LAGOS_SPECS
from .catalog_regional import REGIONAL_SPECS
from .media import ARCHITECTURAL_GALLERIES, ARCHITECTURAL_PHOTOS, SEEDED_PROPERTY_GALLERY_MAP
from .property_builder import PropertySpec, build_catalog_properties
from .recommendation_fixtures import seed_recommendation_fixtures
from .reviews_and_ops import seed_reviews_and_ops
from .users import DEMO_PASSWORD, USERS, get_demo_password_hash

CATALOG_SPECS: List[PropertySpec] = LAGOS_SPECS + ABUJA_SPECS + REGIONAL_SPECS

__all__ = [
    "ARCHITECTURAL_GALLERIES",
    "ARCHITECTURAL_PHOTOS",
    "CATALOG_SPECS",
    "DEMO_PASSWORD",
    "SEEDED_PROPERTY_GALLERY_MAP",
    "USERS",
    "seed_data",
]


def seed_data(session: Session) -> Dict[str, Any]:
    """Idempotently populate locations, amenities, users, anchor data, 200 catalog listings, reviews, and recommendation fixtures."""
    from ..services.amenity_catalog import seed_amenities_if_needed
    from ..services.nigeria_dataset import seed_locations_if_needed

    loc_added = seed_locations_if_needed(session)
    amenities_added = seed_amenities_if_needed(session, commit=False)
    now = datetime.utcnow()
    pw_hash = get_demo_password_hash()

    users_added = 0
    for u in USERS:
        if not session.get(User, u["id"]):
            session.add(
                User(
                    **u,
                    password_hash=pw_hash,
                    is_active=True,
                    created_at=now - timedelta(days=90),
                )
            )
            users_added += 1

    session.flush()

    galleries_backfilled = backfill_seeded_galleries(session)
    anchor_counts = seed_anchor_data(session, now)

    catalog_props = build_catalog_properties(CATALOG_SPECS, now)
    catalog_added = 0
    for prop in catalog_props:
        if not session.get(Property, prop.id):
            session.add(prop)
            catalog_added += 1

    session.flush()

    review_counts = seed_reviews_and_ops(session, now)
    rec_counts = seed_recommendation_fixtures(session, now)
    funnel_events_added = seed_funnel_events(session, now)

    session.commit()

    return {
        "locations_added": loc_added,
        "amenities_added": amenities_added,
        "users_added": users_added,
        "galleries_backfilled": galleries_backfilled,
        "anchor": anchor_counts,
        "catalog_properties_added": catalog_added,
        "reviews_and_ops": review_counts,
        "recommendations": rec_counts,
        "funnel_events_added": funnel_events_added,
    }
