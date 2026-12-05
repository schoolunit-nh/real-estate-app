from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session, select

from ..database import get_session
from ..models.amenity import Amenity
from ..models.location import Location
from ..models.property import Property
from ..services.geocoder import reverse_geocode_coords, search_places
from ..services.nigeria_locations import (
    build_live_catalog_payload,
    find_nearest_area,
    suggest_closest_areas,
)

router = APIRouter(prefix="/api/catalog", tags=["catalog"])


@router.get("/locations")
def get_locations_and_catalog(session: Session = Depends(get_session)):
    published = session.exec(
        select(Property).where(Property.status.in_(["published", "reserved"]))
    ).all()
    db_locations = session.exec(select(Location)).all()
    db_amenities = session.exec(
        select(Amenity).order_by(Amenity.display_order.asc(), Amenity.name.asc())
    ).all()
    return build_live_catalog_payload(
        published,
        db_locations=db_locations,
        db_amenities=db_amenities,
    )


@router.get("/places")
def search_all_places(
    q: str = Query(default=""),
    limit: int = Query(default=8, ge=1, le=20),
    external: bool = True,
    state: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
):
    """Unified all-Nigeria autocomplete across 36 States + FCT + LGAs + estates + cached geocoder."""
    return {
        "query": q,
        "places": search_places(session, q, limit=limit, allow_external=external, state=state),
    }


@router.get("/reverse-geocode")
def reverse_geocode(
    lat: float = Query(...),
    lng: float = Query(...),
    session: Session = Depends(get_session),
):
    """Reverse-geocodes coordinates to Nigerian state/city/area/address with local fallback."""
    return {"place": reverse_geocode_coords(session, lat, lng)}


@router.get("/area-suggest")
def suggest_areas(q: str = Query(default=""), limit: int = Query(default=5, ge=1, le=10)):
    return {"query": q, "suggestions": suggest_closest_areas(q, limit=limit)}


@router.get("/nearest-area")
def nearest_area(lat: float = Query(...), lng: float = Query(...)):
    match = find_nearest_area(lat, lng)
    return {"match": match}
