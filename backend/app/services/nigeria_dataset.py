import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from sqlmodel import Session, select

from ..models.location import Location
from ..models.property import Property
from ..security import new_id
from .nigeria_locations import AREA_COORDINATES, NIGERIA_LOCATIONS, POPULAR_AREAS

_DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "nigeria_lgas.json"


def _load_nigeria_states() -> List[Dict[str, Any]]:
    with _DATA_FILE.open("r", encoding="utf-8") as fh:
        return json.load(fh)


# Complete dataset: all 36 Nigerian States + Abuja (FCT) and all 774 official LGAs
ALL_NIGERIA_STATES: List[Dict[str, Any]] = _load_nigeria_states()

AREA_ALIASES: Dict[str, List[str]] = {
    "Victoria Island": ["VI", "V.I.", "V/I"],
    "Lekki Phase 1": ["Lekki 1", "Lekki Ph 1"],
    "Wuse II": ["Wuse 2"],
    "Magodo Phase 2": ["Magodo 2", "Shangisha"],
    "Ikeja GRA": ["GRA Ikeja"],
    "Katampe Extension": ["Katampe Ext"],
    "Lifecamp": ["Life Camp"],
    "Gwarinpa": ["Gwarimpa"],
    "VGC": ["Victoria Garden City"],
    "Old GRA": ["Port Harcourt GRA", "GRA Port Harcourt"],
    "New GRA": ["GRA Phase 2", "GRA Phase 3"],
    "GRA Enugu": ["Enugu GRA"],
    "Nassarawa GRA": ["GRA Kano"],
}

_STATE_LOOKUP: Dict[str, str] = {
    "federal capital territory": "Abuja (FCT)",
    "fct": "Abuja (FCT)",
    "abuja": "Abuja (FCT)",
    "fct abuja": "Abuja (FCT)",
    "abuja (fct)": "Abuja (FCT)",
}
for _entry in ALL_NIGERIA_STATES:
    _canonical = _entry["state"]
    _low = _canonical.lower()
    _STATE_LOOKUP[_low] = _canonical
    if _low.endswith(" (fct)"):
        _STATE_LOOKUP[_low.replace(" (fct)", "").strip()] = _canonical


def normalize_nigeria_state(raw_state: Optional[str]) -> str:
    """Normalizes any Nigerian state name/variant to its canonical catalog label."""
    if not raw_state or not raw_state.strip():
        return "Nigeria"
    cleaned = raw_state.strip()
    low = cleaned.lower()
    if low in _STATE_LOOKUP:
        return _STATE_LOOKUP[low]
    if low.endswith(" state"):
        stripped = low[: -len(" state")].strip()
        if stripped in _STATE_LOOKUP:
            return _STATE_LOOKUP[stripped]
    return cleaned


def get_state_centroid(state: Optional[str]) -> Optional[Tuple[float, float]]:
    """Returns (lat, lng) centroid for a canonical Nigerian state, if known."""
    if not state:
        return None
    canon = normalize_nigeria_state(state).lower()
    for entry in ALL_NIGERIA_STATES:
        if entry["state"].lower() == canon:
            return (float(entry["lat"]), float(entry["lng"]))
    return None


def seed_locations_if_needed(session: Session) -> int:
    """Idempotently syncs all 36 States + FCT, all 774 LGAs, and curated districts.

    Safe to run on every deploy and startup: adds missing rows, repairs legacy
    fake-centroid coordinates on seeded LGAs, and fixes known dataset typos.
    """
    existing_rows = session.exec(select(Location)).all()
    existing_by_key: Dict[Tuple[str, str, str], Location] = {
        (row.level, row.state.lower(), row.name.lower()): row for row in existing_rows
    }
    popular_set = {p["area"] for p in POPULAR_AREAS}
    state_coords: Dict[str, Tuple[float, float]] = {}
    changed = 0

    # Clean up legacy typo "Ningil" -> "Ningi" in Bauchi if present
    typo_row = existing_by_key.get(("lga", "bauchi", "ningil"))
    if typo_row and typo_row.source == "seed":
        if ("lga", "bauchi", "ningi") in existing_by_key:
            session.delete(typo_row)
        else:
            typo_row.name = "Ningi"
            typo_row.city = "Ningi"
            session.add(typo_row)
            existing_by_key[("lga", "bauchi", "ningi")] = typo_row
        existing_by_key.pop(("lga", "bauchi", "ningil"), None)
        changed += 1

    for st_entry in ALL_NIGERIA_STATES:
        st_name = st_entry["state"]
        st_lat = float(st_entry["lat"])
        st_lng = float(st_entry["lng"])
        state_coords[st_name] = (st_lat, st_lng)

        st_key = ("state", st_name.lower(), st_name.lower())
        if st_key not in existing_by_key:
            row = Location(
                id=new_id(),
                name=st_name,
                level="state",
                state=st_name,
                city=None,
                latitude=st_lat,
                longitude=st_lng,
                aliases=st_entry.get("aliases", []),
                is_popular=st_name in {"Lagos", "Abuja (FCT)", "Rivers", "Oyo"},
                source="seed",
            )
            session.add(row)
            existing_by_key[st_key] = row
            changed += 1

        for lga in st_entry.get("lgas", []):
            key = ("lga", st_name.lower(), lga.lower())
            existing_lga = existing_by_key.get(key)
            if existing_lga is None:
                row = Location(
                    id=new_id(),
                    name=lga,
                    level="lga",
                    state=st_name,
                    city=lga,
                    latitude=None,
                    longitude=None,
                    aliases=[],
                    is_popular=False,
                    source="seed",
                )
                session.add(row)
                existing_by_key[key] = row
                changed += 1
            elif (
                existing_lga.source == "seed"
                and existing_lga.latitude is not None
                and existing_lga.longitude is not None
                and abs(existing_lga.latitude - st_lat) < 1e-4
                and abs(existing_lga.longitude - st_lng) < 1e-4
            ):
                # Clear legacy fake state-centroid coords on seeded LGAs so radius
                # searches don't falsely center on the state capital.
                existing_lga.latitude = None
                existing_lga.longitude = None
                session.add(existing_lga)
                changed += 1

    # Seed curated real-estate districts with verified coordinates & aliases
    for st_block in NIGERIA_LOCATIONS:
        st_name = st_block["state"]
        fallback_lat, fallback_lng = state_coords.get(st_name, (9.0765, 7.3986))
        for ct_block in st_block["cities"]:
            ct_name = ct_block["city"]
            for area_name in ct_block["areas"]:
                key = ("area", st_name.lower(), area_name.lower())
                coords = AREA_COORDINATES.get(area_name, (fallback_lat, fallback_lng))
                desired_aliases = AREA_ALIASES.get(area_name, [])
                existing_area = existing_by_key.get(key)
                if existing_area is None:
                    row = Location(
                        id=new_id(),
                        name=area_name,
                        level="area",
                        state=st_name,
                        city=ct_name,
                        latitude=coords[0],
                        longitude=coords[1],
                        aliases=desired_aliases,
                        is_popular=area_name in popular_set,
                        source="seed",
                    )
                    session.add(row)
                    existing_by_key[key] = row
                    changed += 1
                elif existing_area.source == "seed":
                    updated = False
                    if existing_area.city != ct_name:
                        existing_area.city = ct_name
                        updated = True
                    if desired_aliases != (existing_area.aliases or []):
                        existing_area.aliases = list(desired_aliases)
                        updated = True
                    if updated:
                        session.add(existing_area)
                        changed += 1

    if changed:
        session.commit()
    return changed


def resolve_coordinates_for_place(
    session: Session, state: Optional[str], area: Optional[str]
) -> Optional[Tuple[float, float]]:
    if area:
        if area in AREA_COORDINATES:
            return AREA_COORDINATES[area]
        row = session.exec(
            select(Location).where(Location.name.ilike(area.strip()))
        ).first()
        if row and row.latitude is not None and row.longitude is not None:
            return (row.latitude, row.longitude)
    if state:
        canon = normalize_nigeria_state(state)
        row = session.exec(
            select(Location).where(
                Location.level == "state",
                Location.state.ilike(canon),
            )
        ).first()
        if row and row.latitude is not None and row.longitude is not None:
            return (row.latitude, row.longitude)
        centroid = get_state_centroid(canon)
        if centroid:
            return centroid
    return None


def upsert_location_from_property(session: Session, prop: Property) -> None:
    """Auto-registers newly published areas/estates in Location so all locations stay searchable."""
    if not prop.state:
        return
    st_name = normalize_nigeria_state(prop.state)
    area_name = (prop.area or "").strip()

    state_row = session.exec(
        select(Location).where(Location.level == "state", Location.state.ilike(st_name))
    ).first()
    if not state_row:
        coords = resolve_coordinates_for_place(session, st_name, None)
        state_row = Location(
            id=new_id(),
            name=st_name,
            level="state",
            state=st_name,
            latitude=coords[0] if coords else prop.latitude,
            longitude=coords[1] if coords else prop.longitude,
            source="listing_publish",
        )
        session.add(state_row)

    if area_name:
        area_row = session.exec(
            select(Location).where(
                Location.state.ilike(st_name),
                Location.name.ilike(area_name),
            )
        ).first()
        if not area_row:
            lat = prop.latitude
            lng = prop.longitude
            if lat is None or lng is None:
                fallback = resolve_coordinates_for_place(session, st_name, area_name)
                if fallback:
                    lat, lng = fallback
            session.add(
                Location(
                    id=new_id(),
                    name=area_name,
                    level="area",
                    state=st_name,
                    city=prop.city or None,
                    latitude=lat,
                    longitude=lng,
                    source="listing_publish",
                )
            )
        elif (
            area_row.latitude is None
            and prop.latitude is not None
            and prop.longitude is not None
        ):
            # Enrich coordinate-less LGA/area rows once a real listing is published there
            area_row.latitude = prop.latitude
            area_row.longitude = prop.longitude
            session.add(area_row)
