import json
import re
from typing import Any, Dict, List, Optional, Tuple
import urllib.parse
import urllib.request

from sqlmodel import Session, select

from ..config import get_settings
from ..models.location import GeocodeCache, Location
from ..models.property import Property
from .nigeria_dataset import ALL_NIGERIA_STATES
from .nigeria_locations import find_nearest_area, haversine_km

_USER_AGENT = "JajaRentRealEstate/2.0 (support@jajarent.com)"
_STREET_QUERY_KEYWORDS = {
    "street",
    "st",
    "road",
    "rd",
    "way",
    "close",
    "crescent",
    "avenue",
    "ave",
    "drive",
    "dr",
    "lane",
    "ln",
    "estate",
    "phase",
    "plot",
    "layout",
    "express",
    "expressway",
    "boulevard",
    "blvd",
    "gra",
}


def _build_state_lookup() -> Dict[str, str]:
    lookup: Dict[str, str] = {
        "federal capital territory": "Abuja (FCT)",
        "fct": "Abuja (FCT)",
        "abuja": "Abuja (FCT)",
        "fct abuja": "Abuja (FCT)",
        "abuja (fct)": "Abuja (FCT)",
    }
    for entry in ALL_NIGERIA_STATES:
        canonical = entry["state"]
        low = canonical.lower()
        lookup[low] = canonical
        if low.endswith(" (fct)"):
            lookup[low.replace(" (fct)", "").strip()] = canonical
    return lookup


_STATE_LOOKUP = _build_state_lookup()


def _normalize_nigeria_state(raw_state: Optional[str]) -> str:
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


def _dedupe_label_parts(parts: List[Optional[str]]) -> str:
    cleaned: List[str] = []
    seen: set[str] = set()
    for raw in parts:
        val = (raw or "").strip()
        if not val or val.lower() == "nigeria":
            continue
        low = val.lower()
        if low in seen:
            continue
        seen.add(low)
        cleaned.append(val)
    return ", ".join(cleaned)


def _fetch_json(url: str, timeout: int = 5) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": _USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", errors="ignore"))


def _is_nigeria_photon(props: Dict[str, Any]) -> bool:
    country = (props.get("country") or "").lower()
    countrycode = (props.get("countrycode") or "").lower()
    if countrycode:
        return countrycode == "ng"
    if country:
        return "nigeria" in country
    return True


def _parse_photon_properties(props: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Extracts normalized address, area, city, state, and label from Photon feature properties."""
    if not _is_nigeria_photon(props):
        return None

    osm_key = (props.get("osm_key") or "").lower()
    ptype = (props.get("type") or "").lower()
    housenumber = (props.get("housenumber") or "").strip()
    street = (props.get("street") or "").strip()
    name = (props.get("name") or "").strip()
    district = (
        props.get("district") or props.get("suburb") or props.get("locality") or ""
    ).strip()
    city_raw = (props.get("city") or "").strip()
    county = (props.get("county") or "").strip()
    state = _normalize_nigeria_state(props.get("state") or "")

    address: Optional[str] = None
    area: Optional[str] = None
    city: Optional[str] = None

    if ptype == "street" or osm_key == "highway":
        street_name = street or name
        address = f"{housenumber} {street_name}".strip() or None
        area = (
            district
            or (city_raw if city_raw and city_raw.lower() != state.lower() else "")
            or None
        )
        city = county or city_raw or area or None
    elif street:
        address = f"{housenumber} {street}".strip() or None
        area = (
            district
            or (city_raw if city_raw and city_raw.lower() != state.lower() else "")
            or None
        )
        city = county or city_raw or area or None
    else:
        area = (
            district
            or (
                name
                if name and name.lower() not in {city_raw.lower(), state.lower()}
                else ""
            )
            or None
        )
        city = city_raw or county or area or None

    primary = (
        address
        or (name if name and name.lower() not in {state.lower()} else "")
        or area
        or city
        or ""
    )
    if not primary and state == "Nigeria":
        return None

    label = _dedupe_label_parts(
        [
            primary,
            area if area and area.lower() != primary.lower() else None,
            city,
            state,
        ]
    )
    level = "street" if (ptype == "street" or osm_key == "highway" or address) else "place"
    return {
        "label": label or state,
        "name": primary or area or city or state,
        "level": level,
        "area": area,
        "city": city,
        "state": state,
        "address": address,
    }


def _parse_nominatim_address(
    addr: Dict[str, Any], display_name: str = ""
) -> Dict[str, Optional[str]]:
    """Extracts normalized address, area, city, state, and label from Nominatim addressdetails."""
    road = (
        addr.get("road")
        or addr.get("pedestrian")
        or addr.get("residential")
        or addr.get("footway")
        or ""
    ).strip()
    house_number = (addr.get("house_number") or "").strip()
    address = f"{house_number} {road}".strip() if road else None

    state = _normalize_nigeria_state(addr.get("state") or "")
    area_candidate = (
        addr.get("neighbourhood")
        or addr.get("quarter")
        or addr.get("suburb")
        or addr.get("city_district")
        or addr.get("village")
        or addr.get("hamlet")
        or addr.get("town")
        or addr.get("city")
        or ""
    ).strip()
    area = (
        area_candidate
        if area_candidate and area_candidate.lower() != state.lower()
        else None
    )

    city_candidate = (
        addr.get("county")
        or addr.get("city")
        or addr.get("town")
        or addr.get("municipality")
        or addr.get("state_district")
        or area
        or ""
    ).strip()
    city = (
        city_candidate
        if city_candidate and city_candidate.lower() != state.lower()
        else area
    )

    first_segment = display_name.split(",")[0].strip() if display_name else ""
    primary = address or first_segment or area or city or ""
    label = _dedupe_label_parts(
        [
            primary,
            area if area and area.lower() != primary.lower() else None,
            city,
            state,
        ]
    )
    return {
        "label": label or (display_name.replace(", Nigeria", "").strip() or state),
        "name": primary or area or city or state,
        "address": address,
        "area": area,
        "city": city or None,
        "state": state,
    }


def _query_photon(query: str, limit: int = 5) -> List[Dict[str, Any]]:
    encoded = urllib.parse.quote(query.strip())
    # Bounding box covering Nigeria (lon_min, lat_min, lon_max, lat_max)
    url = f"https://photon.komoot.io/api/?q={encoded}&bbox=2.6,4.2,14.7,13.9&limit={limit}"
    data = _fetch_json(url, timeout=5)

    results: List[Dict[str, Any]] = []
    for feat in data.get("features", []):
        props = feat.get("properties", {})
        coords = (feat.get("geometry") or {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        parsed = _parse_photon_properties(props)
        if not parsed:
            continue
        lng, lat = float(coords[0]), float(coords[1])
        results.append(
            {
                "label": parsed["label"],
                "name": parsed["name"],
                "level": parsed["level"],
                "area": parsed["area"],
                "city": parsed["city"],
                "state": parsed["state"],
                "address": parsed["address"],
                "latitude": lat,
                "longitude": lng,
                "count": 0,
                "source": "photon",
            }
        )
    return results


def _query_nominatim(query: str, limit: int = 5) -> List[Dict[str, Any]]:
    encoded = urllib.parse.quote(query.strip())
    url = (
        f"https://nominatim.openstreetmap.org/search"
        f"?format=jsonv2&q={encoded}&countrycodes=ng&addressdetails=1&limit={limit}"
    )
    data = _fetch_json(url, timeout=5)
    if not isinstance(data, list):
        return []

    results: List[Dict[str, Any]] = []
    for item in data[:limit]:
        try:
            lat = float(item["lat"])
            lng = float(item["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        parsed = _parse_nominatim_address(
            item.get("address") or {},
            item.get("display_name") or "",
        )
        results.append(
            {
                "label": parsed["label"],
                "name": parsed["name"],
                "level": "street" if parsed["address"] else "place",
                "area": parsed["area"],
                "city": parsed["city"],
                "state": parsed["state"],
                "address": parsed["address"],
                "latitude": lat,
                "longitude": lng,
                "count": 0,
                "source": "nominatim",
            }
        )
    return results


def _reverse_nominatim(lat: float, lng: float) -> Optional[Dict[str, Any]]:
    url = (
        f"https://nominatim.openstreetmap.org/reverse"
        f"?format=jsonv2&lat={lat}&lon={lng}&addressdetails=1&zoom=18"
    )
    data = _fetch_json(url, timeout=5)
    if not isinstance(data, dict) or data.get("error"):
        return None
    addr = data.get("address") or {}
    country_code = (addr.get("country_code") or "").lower()
    if country_code and country_code != "ng":
        return None
    parsed = _parse_nominatim_address(addr, data.get("display_name") or "")
    return {
        "label": parsed["label"],
        "state": parsed["state"],
        "city": parsed["city"],
        "area": parsed["area"],
        "address": parsed["address"],
        "latitude": lat,
        "longitude": lng,
        "source": "nominatim",
    }


def _extract_google_components(comps: List[Dict[str, Any]]) -> Dict[str, Optional[str]]:
    raw_state = ""
    city = ""
    area = ""
    street_number = ""
    route = ""
    for c in comps:
        types = set(c.get("types", []))
        long_name = (c.get("long_name") or "").strip()
        if "administrative_area_level_1" in types:
            raw_state = long_name
        elif "locality" in types or "administrative_area_level_2" in types:
            city = city or long_name
        elif "sublocality" in types or "sublocality_level_1" in types or "neighborhood" in types:
            area = area or long_name
        elif "street_number" in types:
            street_number = street_number or long_name
        elif "route" in types:
            route = route or long_name
    address = f"{street_number} {route}".strip() if route else None
    return {
        "state": _normalize_nigeria_state(raw_state),
        "city": city or None,
        "area": area or None,
        "address": address,
    }


def _query_google(query: str, api_key: str, limit: int = 5) -> List[Dict[str, Any]]:
    encoded = urllib.parse.quote(query)
    url = (
        f"https://maps.googleapis.com/maps/api/geocode/json"
        f"?address={encoded}&components=country:NG&key={urllib.parse.quote(api_key)}"
    )
    data = _fetch_json(url, timeout=5)

    results: List[Dict[str, Any]] = []
    for item in data.get("results", [])[:limit]:
        loc = (item.get("geometry") or {}).get("location") or {}
        lat, lng = loc.get("lat"), loc.get("lng")
        if lat is None or lng is None:
            continue
        comps = _extract_google_components(item.get("address_components", []))
        formatted = item.get("formatted_address", query)
        name = comps["address"] or comps["area"] or comps["city"] or formatted.split(",")[0]
        results.append(
            {
                "label": formatted.replace(", Nigeria", ""),
                "name": name,
                "level": "street" if comps["address"] else "place",
                "area": comps["area"] or comps["city"] or name,
                "city": comps["city"],
                "state": comps["state"],
                "address": comps["address"],
                "latitude": float(lat),
                "longitude": float(lng),
                "count": 0,
                "source": "google",
            }
        )
    return results


def _reverse_google(lat: float, lng: float, api_key: str) -> Optional[Dict[str, Any]]:
    url = (
        f"https://maps.googleapis.com/maps/api/geocode/json"
        f"?latlng={lat},{lng}&key={urllib.parse.quote(api_key)}"
    )
    data = _fetch_json(url, timeout=5)
    items = data.get("results") or []
    if not items:
        return None
    top = items[0]
    comps = _extract_google_components(top.get("address_components", []))
    formatted = (top.get("formatted_address") or "").replace(", Nigeria", "").strip()
    return {
        "label": formatted or _dedupe_label_parts([comps["address"], comps["area"], comps["city"], comps["state"]]),
        "state": comps["state"],
        "city": comps["city"],
        "area": comps["area"],
        "address": comps["address"],
        "latitude": lat,
        "longitude": lng,
        "source": "google",
    }


def _query_mapbox(query: str, token: str, limit: int = 5) -> List[Dict[str, Any]]:
    encoded = urllib.parse.quote(query)
    url = (
        f"https://api.mapbox.com/geocoding/v5/mapbox.places/{encoded}.json"
        f"?country=ng&limit={limit}&access_token={urllib.parse.quote(token)}"
    )
    data = _fetch_json(url, timeout=5)

    results: List[Dict[str, Any]] = []
    for feat in data.get("features", [])[:limit]:
        center = feat.get("center") or []
        if len(center) < 2:
            continue
        lng, lat = float(center[0]), float(center[1])
        name = (feat.get("text") or "").strip()
        num = (feat.get("address") or "").strip()
        place_types = set(feat.get("place_type") or [])
        address = f"{num} {name}".strip() if "address" in place_types and name else None
        place_name = (feat.get("place_name") or name).replace(", Nigeria", "")
        raw_state = ""
        city = ""
        area = ""
        for ctx in feat.get("context", []):
            cid = ctx.get("id", "")
            if cid.startswith("region"):
                raw_state = ctx.get("text", "")
            elif cid.startswith("neighborhood") or cid.startswith("locality"):
                area = area or ctx.get("text", "")
            elif cid.startswith("place"):
                city = city or ctx.get("text", "")
        state = _normalize_nigeria_state(raw_state)
        results.append(
            {
                "label": place_name,
                "name": address or name,
                "level": "street" if address else "place",
                "area": area or (name if not address else "") or city or None,
                "city": city or None,
                "state": state,
                "address": address,
                "latitude": lat,
                "longitude": lng,
                "count": 0,
                "source": "mapbox",
            }
        )
    return results


def _reverse_mapbox(lat: float, lng: float, token: str) -> Optional[Dict[str, Any]]:
    url = (
        f"https://api.mapbox.com/geocoding/v5/mapbox.places/{lng},{lat}.json"
        f"?country=ng&limit=1&access_token={urllib.parse.quote(token)}"
    )
    data = _fetch_json(url, timeout=5)
    features = data.get("features") or []
    if not features:
        return None
    feat = features[0]
    name = (feat.get("text") or "").strip()
    num = (feat.get("address") or "").strip()
    place_types = set(feat.get("place_type") or [])
    address = f"{num} {name}".strip() if "address" in place_types and name else None
    raw_state = ""
    city = ""
    area = ""
    for ctx in feat.get("context", []):
        cid = ctx.get("id", "")
        if cid.startswith("region"):
            raw_state = ctx.get("text", "")
        elif cid.startswith("neighborhood") or cid.startswith("locality"):
            area = area or ctx.get("text", "")
        elif cid.startswith("place"):
            city = city or ctx.get("text", "")
    state = _normalize_nigeria_state(raw_state)
    place_name = (feat.get("place_name") or name).replace(", Nigeria", "").strip()
    return {
        "label": place_name or _dedupe_label_parts([address, area, city, state]),
        "state": state,
        "city": city or None,
        "area": area or None,
        "address": address,
        "latitude": lat,
        "longitude": lng,
        "source": "mapbox",
    }


def _merge_external_hits(primary: List[Dict[str, Any]], secondary: List[Dict[str, Any]], limit: int) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    seen: set[Tuple[str, str]] = set()
    for item in primary + secondary:
        key = (
            (item.get("label") or "").strip().lower(),
            (item.get("address") or "").strip().lower(),
        )
        if key in seen:
            continue
        seen.add(key)
        merged.append(item)
        if len(merged) >= limit:
            break
    return merged


def _fetch_external_places(session: Session, query: str, limit: int = 5) -> List[Dict[str, Any]]:
    settings = get_settings()
    provider = (settings.geocode_provider or "photon").lower()
    if provider == "none":
        return []
    if provider == "google" and not settings.google_maps_api_key:
        provider = "photon"
    if provider == "mapbox" and not settings.mapbox_token:
        provider = "photon"

    cache_key = f"{provider}:v2:{query.strip().lower()}"
    cached = session.get(GeocodeCache, cache_key)
    if cached and cached.results_json:
        return list(cached.results_json)

    results: List[Dict[str, Any]] = []
    if provider == "google" and settings.google_maps_api_key:
        try:
            results = _query_google(query, settings.google_maps_api_key, limit=limit)
        except Exception:
            results = []
    elif provider == "mapbox" and settings.mapbox_token:
        try:
            results = _query_mapbox(query, settings.mapbox_token, limit=limit)
        except Exception:
            results = []
    else:
        photon_hits: List[Dict[str, Any]] = []
        nominatim_hits: List[Dict[str, Any]] = []
        try:
            photon_hits = _query_photon(query, limit=limit)
        except Exception:
            photon_hits = []
        if len(photon_hits) < limit:
            try:
                nominatim_hits = _query_nominatim(query, limit=limit)
            except Exception:
                nominatim_hits = []
        results = _merge_external_hits(photon_hits, nominatim_hits, limit=limit)

    if not results:
        return []

    try:
        if cached:
            cached.results_json = results
            session.add(cached)
        else:
            session.add(
                GeocodeCache(
                    query_key=cache_key,
                    provider=provider,
                    results_json=results,
                )
            )
        session.commit()
    except Exception:
        session.rollback()
    return results


def _is_street_or_address_query(q: str) -> bool:
    if "," in q or any(ch.isdigit() for ch in q):
        return True
    tokens = set(re.findall(r"[a-z0-9]+", q.lower()))
    return bool(tokens & _STREET_QUERY_KEYWORDS)


def search_places(
    session: Session,
    query: str,
    *,
    limit: int = 8,
    allow_external: bool = True,
    state: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Searches all 36+FCT local Location records (with live listing counts) + cached geocoder fallback."""
    q = query.strip().lower()
    tokens = re.findall(r"[a-z0-9]+", q)
    state_filter = _normalize_nigeria_state(state).lower() if state and state.strip() else None

    published = session.exec(
        select(Property).where(Property.status.in_(["published", "reserved"]))
    ).all()
    state_counts: Dict[str, int] = {}
    area_counts: Dict[Tuple[str, str], int] = {}
    for p in published:
        if p.state:
            state_counts[p.state.lower()] = state_counts.get(p.state.lower(), 0) + 1
        if p.state and p.area:
            key = (p.state.lower(), p.area.lower())
            area_counts[key] = area_counts.get(key, 0) + 1

    all_locs = session.exec(select(Location)).all()
    scored: List[Tuple[float, Dict[str, Any]]] = []

    for loc in all_locs:
        name_l = loc.name.lower()
        state_l = loc.state.lower()
        city_l = (loc.city or "").lower()
        aliases_l = [a.lower() for a in (loc.aliases or [])]

        if state_filter:
            if state_l != state_filter:
                continue
            if loc.level == "state" and (not q or q not in state_l):
                continue

        if not q:
            cnt = (
                state_counts.get(state_l, 0)
                if loc.level == "state"
                else area_counts.get((state_l, name_l), 0)
            )
            if not state_filter and cnt == 0 and not loc.is_popular:
                continue
            score = cnt * 10 + (5 if loc.is_popular else 0) + (2 if loc.level == "state" else 1)
        else:
            combined_haystack = f"{name_l} {city_l} {state_l} {' '.join(aliases_l)}"
            direct_match = (
                q in name_l
                or q in state_l
                or (city_l and q in city_l)
                or any(q == al or q in al for al in aliases_l)
            )
            token_match = len(tokens) >= 2 and all(tok in combined_haystack for tok in tokens)
            if not (direct_match or token_match):
                continue
            cnt = (
                state_counts.get(state_l, 0)
                if loc.level == "state"
                else area_counts.get((state_l, name_l), 0)
            )
            exact_bonus = (
                50
                if (name_l == q or q in aliases_l)
                else (25 if name_l.startswith(q) else (15 if direct_match else 5))
            )
            level_bonus = 8 if loc.level == "area" else (6 if loc.level == "state" else 2)
            score = exact_bonus + cnt * 10 + level_bonus + (4 if loc.is_popular else 0)

        label = loc.state if loc.level == "state" else f"{loc.name}, {loc.state}"
        scored.append(
            (
                score,
                {
                    "label": label,
                    "name": loc.name,
                    "level": loc.level,
                    "area": None if loc.level == "state" else loc.name,
                    "city": loc.city,
                    "state": loc.state,
                    "address": None,
                    "latitude": loc.latitude,
                    "longitude": loc.longitude,
                    "count": (
                        state_counts.get(state_l, 0)
                        if loc.level == "state"
                        else area_counts.get((state_l, name_l), 0)
                    ),
                    "source": "local",
                },
            )
        )

    scored.sort(key=lambda pair: (-pair[0], pair[1]["label"]))
    results: List[Dict[str, Any]] = []
    seen_labels: set[str] = set()
    for _, item in scored:
        key = item["label"].lower()
        if key not in seen_labels:
            seen_labels.add(key)
            results.append(item)
            if len(results) >= limit:
                break

    street_query = _is_street_or_address_query(q)
    should_fetch_ext = (
        allow_external
        and len(q) >= 3
        and (len(results) < 4 or street_query or (" " in q and len(results) < limit))
    )
    if should_fetch_ext:
        ext_query = query.strip()
        if state and state.strip() and state.strip().lower() not in q:
            ext_query = f"{ext_query}, {state.strip()}"
        ext = _fetch_external_places(session, ext_query, limit=max(5, limit))
        if state_filter:
            ext.sort(
                key=lambda item: (
                    0 if (item.get("state") or "").lower() == state_filter else 1
                )
            )
        if street_query:
            street_hits = [item for item in ext if item.get("address")]
            other_ext = [item for item in ext if not item.get("address")]
            combined = street_hits + results + other_ext
            deduped: List[Dict[str, Any]] = []
            seen_keys: set[Tuple[str, str]] = set()
            for item in combined:
                k = (
                    (item.get("label") or "").lower(),
                    (item.get("address") or "").lower(),
                )
                if k in seen_keys:
                    continue
                seen_keys.add(k)
                deduped.append(item)
                if len(deduped) >= limit:
                    break
            return deduped

        for item in ext:
            key = item["label"].lower()
            if key not in seen_labels:
                seen_labels.add(key)
                results.append(item)
                if len(results) >= limit:
                    break

    return results[:limit]


def _local_location_fallback(
    session: Session, lat: float, lng: float
) -> Optional[Dict[str, Any]]:
    all_locs = session.exec(select(Location)).all()
    best_specific: Optional[Tuple[float, Location]] = None
    best_any: Optional[Tuple[float, Location]] = None
    for loc in all_locs:
        if loc.latitude is None or loc.longitude is None:
            continue
        dist = haversine_km(lat, lng, loc.latitude, loc.longitude)
        if best_any is None or dist < best_any[0]:
            best_any = (dist, loc)
        if loc.level != "state" and dist <= 25.0:
            if best_specific is None or dist < best_specific[0]:
                best_specific = (dist, loc)

    chosen = best_specific or best_any
    if chosen:
        _, loc = chosen
        area = None if loc.level == "state" else loc.name
        label = loc.state if loc.level == "state" else f"{loc.name}, {loc.state}"
        return {
            "label": label,
            "state": loc.state,
            "city": loc.city,
            "area": area,
            "address": None,
            "latitude": lat,
            "longitude": lng,
            "source": "local",
        }

    nearest = find_nearest_area(lat, lng)
    if nearest:
        return {
            "label": f"{nearest['area']}, {nearest['state']}",
            "state": nearest["state"],
            "city": nearest["city"],
            "area": nearest["area"],
            "address": None,
            "latitude": lat,
            "longitude": lng,
            "source": "local",
        }
    return None


def reverse_geocode_coords(
    session: Session, lat: float, lng: float
) -> Optional[Dict[str, Any]]:
    """Resolves coordinates to Nigerian state/city/area/address via Photon + Nominatim with local fallback."""
    settings = get_settings()
    provider = (settings.geocode_provider or "photon").lower()
    if provider == "google" and not settings.google_maps_api_key:
        provider = "photon"
    if provider == "mapbox" and not settings.mapbox_token:
        provider = "photon"

    resolved: Optional[Dict[str, Any]] = None

    if provider == "google" and settings.google_maps_api_key:
        try:
            resolved = _reverse_google(lat, lng, settings.google_maps_api_key)
        except Exception:
            resolved = None
    elif provider == "mapbox" and settings.mapbox_token:
        try:
            resolved = _reverse_mapbox(lat, lng, settings.mapbox_token)
        except Exception:
            resolved = None
    elif provider != "none":
        photon_place: Optional[Dict[str, Any]] = None
        try:
            url = f"https://photon.komoot.io/reverse?lon={lng}&lat={lat}"
            data = _fetch_json(url, timeout=5)
            features = data.get("features") or []
            if features:
                parsed = _parse_photon_properties(features[0].get("properties", {}))
                if parsed:
                    photon_place = {
                        "label": parsed["label"],
                        "state": parsed["state"],
                        "city": parsed["city"],
                        "area": parsed["area"],
                        "address": parsed["address"],
                        "latitude": lat,
                        "longitude": lng,
                        "source": "photon",
                    }
        except Exception:
            photon_place = None

        needs_nominatim = (
            photon_place is None
            or not photon_place.get("address")
            or not photon_place.get("area")
            or photon_place.get("state") in {None, "", "Nigeria"}
        )
        nominatim_place: Optional[Dict[str, Any]] = None
        if needs_nominatim:
            try:
                nominatim_place = _reverse_nominatim(lat, lng)
            except Exception:
                nominatim_place = None

        if photon_place and nominatim_place:
            state_val = (
                photon_place["state"]
                if photon_place.get("state") not in {None, "", "Nigeria"}
                else nominatim_place.get("state") or "Nigeria"
            )
            address_val = photon_place.get("address") or nominatim_place.get("address")
            area_val = photon_place.get("area") or nominatim_place.get("area")
            city_val = photon_place.get("city") or nominatim_place.get("city")
            resolved = {
                "label": "",
                "state": state_val,
                "city": city_val,
                "area": area_val,
                "address": address_val,
                "latitude": lat,
                "longitude": lng,
                "source": "osm",
            }
        else:
            resolved = photon_place or nominatim_place

    local_fallback = _local_location_fallback(session, lat, lng)
    if resolved:
        if local_fallback:
            if not resolved.get("state") or resolved.get("state") == "Nigeria":
                resolved["state"] = local_fallback["state"]
            if not resolved.get("area"):
                resolved["area"] = local_fallback.get("area")
            if not resolved.get("city"):
                resolved["city"] = local_fallback.get("city")
        resolved["label"] = (
            _dedupe_label_parts(
                [
                    resolved.get("address"),
                    resolved.get("area"),
                    resolved.get("city"),
                    resolved.get("state"),
                ]
            )
            or f"{lat:.4f}, {lng:.4f}"
        )
        return resolved

    return local_fallback
