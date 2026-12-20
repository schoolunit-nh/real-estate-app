from abc import ABC, abstractmethod
from datetime import datetime, timedelta
from difflib import SequenceMatcher
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
import urllib.parse
import urllib.request

from sqlalchemy import func
from sqlmodel import Session, select

from ..config import Settings, get_settings
from ..models.location import GeocodeCache, Location
from ..models.property import Property
from .nigeria_dataset import get_state_centroid, normalize_nigeria_state
from .nigeria_locations import find_nearest_area, haversine_km

logger = logging.getLogger(__name__)

_USER_AGENT = "JajaRentRealEstate/2.0 (support@jajarent.com)"
GEOCODE_CACHE_TTL_DAYS = 7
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
    "junction",
    "bus",
    "stop",
}


def _normalize_nigeria_state(raw_state: Optional[str]) -> str:
    return normalize_nigeria_state(raw_state)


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


# ---------------------------------------------------------------------------
# Provider parsers (Mapbox v6, Google Places/Geocoding, Photon, Nominatim)
# ---------------------------------------------------------------------------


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


def _parse_mapbox_v6_feature(feat: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Extracts normalized place data from a Mapbox Geocoding v6 GeoJSON feature."""
    props = feat.get("properties") or {}
    geom = feat.get("geometry") or {}
    coords = geom.get("coordinates") or []
    if len(coords) < 2:
        coord_obj = props.get("coordinates") or {}
        if coord_obj.get("longitude") is not None and coord_obj.get("latitude") is not None:
            coords = [coord_obj["longitude"], coord_obj["latitude"]]
        else:
            return None

    lng, lat = float(coords[0]), float(coords[1])
    ctx = props.get("context") or {}
    country_code = ((ctx.get("country") or {}).get("country_code") or "").lower()
    if country_code and country_code != "ng":
        return None

    feature_type = (props.get("feature_type") or "").lower()
    name = (props.get("name") or props.get("name_preferred") or "").strip()
    raw_state = ((ctx.get("region") or {}).get("name") or "").strip()
    state = _normalize_nigeria_state(raw_state)

    neighborhood = ((ctx.get("neighborhood") or {}).get("name") or "").strip()
    locality = ((ctx.get("locality") or {}).get("name") or "").strip()
    place = ((ctx.get("place") or {}).get("name") or "").strip()
    district = ((ctx.get("district") or {}).get("name") or "").strip()
    street_name = ((ctx.get("street") or {}).get("name") or "").strip()
    addr_ctx = ctx.get("address") or {}
    addr_number = (addr_ctx.get("address_number") or "").strip()
    addr_street = (addr_ctx.get("street_name") or street_name).strip()

    address: Optional[str] = None
    if feature_type in {"address", "street"}:
        if addr_number and addr_street:
            address = f"{addr_number} {addr_street}".strip()
        else:
            address = (addr_ctx.get("name") or name or addr_street).strip() or None
    elif addr_street:
        address = f"{addr_number} {addr_street}".strip() if addr_number else addr_street

    area_candidate = neighborhood or locality or (name if feature_type in {"neighborhood", "locality"} else "")
    area = area_candidate if area_candidate and area_candidate.lower() != state.lower() else None

    city_candidate = place or district or (name if feature_type in {"place", "district"} else "") or area or ""
    city = city_candidate if city_candidate and city_candidate.lower() != state.lower() else area

    if feature_type == "region":
        level = "state"
        area = None
        city = None
        address = None
        primary = state
    elif address or feature_type in {"address", "street"}:
        level = "street"
        primary = address or name
    elif feature_type == "district":
        level = "lga"
        primary = name or city or state
    elif feature_type in {"neighborhood", "locality"}:
        level = "area"
        primary = area or name
    else:
        level = "place"
        primary = name or area or city or state

    label = _dedupe_label_parts(
        [
            primary,
            area if area and area.lower() != (primary or "").lower() else None,
            city if city and city.lower() != (primary or "").lower() else None,
            state,
        ]
    )
    if not label:
        full_addr = (props.get("full_address") or props.get("place_formatted") or "").replace(", Nigeria", "").strip()
        label = full_addr or state

    return {
        "label": label,
        "name": primary or area or city or state,
        "level": level,
        "area": area,
        "city": city or None,
        "state": state,
        "address": address,
        "latitude": lat,
        "longitude": lng,
        "count": 0,
        "source": "mapbox",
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


# ---------------------------------------------------------------------------
# Low-level provider HTTP functions (kept modular & easily mockable in tests)
# ---------------------------------------------------------------------------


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


def _query_mapbox(
    query: str,
    token: str,
    limit: int = 5,
    proximity: Optional[Tuple[float, float]] = None,
) -> List[Dict[str, Any]]:
    params: Dict[str, Any] = {
        "q": query.strip(),
        "country": "ng",
        "autocomplete": "true",
        "limit": min(max(limit, 1), 10),
        "access_token": token,
    }
    if proximity:
        # Mapbox expects proximity=longitude,latitude
        params["proximity"] = f"{proximity[1]:.5f},{proximity[0]:.5f}"
    url = f"https://api.mapbox.com/search/geocode/v6/forward?{urllib.parse.urlencode(params)}"
    data = _fetch_json(url, timeout=5)

    results: List[Dict[str, Any]] = []
    for feat in data.get("features", [])[:limit]:
        parsed = _parse_mapbox_v6_feature(feat)
        if parsed:
            results.append(parsed)
    return results


def _reverse_mapbox(lat: float, lng: float, token: str) -> Optional[Dict[str, Any]]:
    params = urllib.parse.urlencode(
        {
            "longitude": f"{lng:.6f}",
            "latitude": f"{lat:.6f}",
            "country": "ng",
            "limit": 1,
            "access_token": token,
        }
    )
    url = f"https://api.mapbox.com/search/geocode/v6/reverse?{params}"
    data = _fetch_json(url, timeout=5)
    features = data.get("features") or []
    if not features:
        return None
    parsed = _parse_mapbox_v6_feature(features[0])
    if not parsed:
        return None
    return {
        "label": parsed["label"],
        "state": parsed["state"],
        "city": parsed["city"],
        "area": parsed["area"],
        "address": parsed["address"],
        "latitude": lat,
        "longitude": lng,
        "source": "mapbox",
    }


def _query_google_places(query: str, api_key: str, limit: int = 5) -> List[Dict[str, Any]]:
    """Uses Google Places Autocomplete + Details (falling back to Geocoding API if needed)."""
    ac_params = urllib.parse.urlencode(
        {
            "input": query.strip(),
            "components": "country:ng",
            "key": api_key,
        }
    )
    ac_url = f"https://maps.googleapis.com/maps/api/place/autocomplete/json?{ac_params}"
    ac_data = _fetch_json(ac_url, timeout=5)
    status = (ac_data.get("status") or "").upper()
    if status not in {"OK", "ZERO_RESULTS"}:
        # e.g., REQUEST_DENIED if only Geocoding API is enabled on this key
        return _query_google_geocode(query, api_key, limit=limit)

    predictions = (ac_data.get("predictions") or [])[:limit]
    if not predictions:
        return []

    results: List[Dict[str, Any]] = []
    for pred in predictions:
        place_id = pred.get("place_id")
        if not place_id:
            continue
        det_params = urllib.parse.urlencode(
            {
                "place_id": place_id,
                "fields": "geometry,address_components,formatted_address,name",
                "key": api_key,
            }
        )
        det_url = f"https://maps.googleapis.com/maps/api/place/details/json?{det_params}"
        try:
            det_data = _fetch_json(det_url, timeout=4)
        except Exception:
            continue
        item = det_data.get("result") or {}
        loc = (item.get("geometry") or {}).get("location") or {}
        lat, lng = loc.get("lat"), loc.get("lng")
        if lat is None or lng is None:
            continue
        comps = _extract_google_components(item.get("address_components", []))
        formatted = (item.get("formatted_address") or pred.get("description") or query).replace(
            ", Nigeria", ""
        )
        name = (
            comps["address"]
            or item.get("name")
            or comps["area"]
            or comps["city"]
            or formatted.split(",")[0]
        )
        results.append(
            {
                "label": formatted,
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


def _query_google_geocode(query: str, api_key: str, limit: int = 5) -> List[Dict[str, Any]]:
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


# Keep alias for any external caller
_query_google = _query_google_places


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
        "label": formatted
        or _dedupe_label_parts([comps["address"], comps["area"], comps["city"], comps["state"]]),
        "state": comps["state"],
        "city": comps["city"],
        "area": comps["area"],
        "address": comps["address"],
        "latitude": lat,
        "longitude": lng,
        "source": "google",
    }


def _merge_external_hits(
    primary: List[Dict[str, Any]], secondary: List[Dict[str, Any]], limit: int
) -> List[Dict[str, Any]]:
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


# ---------------------------------------------------------------------------
# Abstracted Geocoding Provider Interface & Automatic Fallback Chain
# ---------------------------------------------------------------------------


class GeocodingProvider(ABC):
    name: str

    @abstractmethod
    def is_configured(self) -> bool:
        ...

    @abstractmethod
    def autocomplete(
        self,
        query: str,
        *,
        limit: int = 6,
        proximity: Optional[Tuple[float, float]] = None,
    ) -> List[Dict[str, Any]]:
        ...

    @abstractmethod
    def reverse(self, lat: float, lng: float) -> Optional[Dict[str, Any]]:
        ...


class MapboxPlacesProvider(GeocodingProvider):
    name = "mapbox"

    def __init__(self, token: Optional[str]) -> None:
        self._token = (token or "").strip()

    def is_configured(self) -> bool:
        return bool(self._token)

    def autocomplete(
        self,
        query: str,
        *,
        limit: int = 6,
        proximity: Optional[Tuple[float, float]] = None,
    ) -> List[Dict[str, Any]]:
        return _query_mapbox(query, self._token, limit=limit, proximity=proximity)

    def reverse(self, lat: float, lng: float) -> Optional[Dict[str, Any]]:
        return _reverse_mapbox(lat, lng, self._token)


class GooglePlacesProvider(GeocodingProvider):
    name = "google"

    def __init__(self, api_key: Optional[str]) -> None:
        self._api_key = (api_key or "").strip()

    def is_configured(self) -> bool:
        return bool(self._api_key)

    def autocomplete(
        self,
        query: str,
        *,
        limit: int = 6,
        proximity: Optional[Tuple[float, float]] = None,
    ) -> List[Dict[str, Any]]:
        return _query_google_places(query, self._api_key, limit=limit)

    def reverse(self, lat: float, lng: float) -> Optional[Dict[str, Any]]:
        return _reverse_google(lat, lng, self._api_key)


class OsmPlacesProvider(GeocodingProvider):
    name = "photon"

    def is_configured(self) -> bool:
        return True

    def autocomplete(
        self,
        query: str,
        *,
        limit: int = 6,
        proximity: Optional[Tuple[float, float]] = None,
    ) -> List[Dict[str, Any]]:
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
        return _merge_external_hits(photon_hits, nominatim_hits, limit=limit)

    def reverse(self, lat: float, lng: float) -> Optional[Dict[str, Any]]:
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
            return {
                "label": "",
                "state": state_val,
                "city": photon_place.get("city") or nominatim_place.get("city"),
                "area": photon_place.get("area") or nominatim_place.get("area"),
                "address": photon_place.get("address") or nominatim_place.get("address"),
                "latitude": lat,
                "longitude": lng,
                "source": "osm",
            }
        return photon_place or nominatim_place


def build_provider_chain(settings: Optional[Settings] = None) -> List[GeocodingProvider]:
    """Returns an ordered failover chain of configured geocoding providers."""
    cfg = settings or get_settings()
    desired = (cfg.geocode_provider or "photon").strip().lower()
    if desired == "none":
        return []

    mapbox = MapboxPlacesProvider(cfg.mapbox_token)
    google = GooglePlacesProvider(cfg.google_maps_api_key)
    osm = OsmPlacesProvider()

    if desired == "mapbox":
        candidates: List[GeocodingProvider] = [mapbox, google, osm]
    elif desired == "google":
        candidates = [google, mapbox, osm]
    elif desired == "auto":
        candidates = [mapbox, google, osm]
    else:
        # photon / osm
        candidates = [osm]

    return [p for p in candidates if p.is_configured()]


def _is_cache_fresh(cached: Optional[GeocodeCache]) -> bool:
    if not cached or not cached.results_json:
        return False
    if cached.created_at is None:
        return False
    return datetime.utcnow() - cached.created_at < timedelta(days=GEOCODE_CACHE_TTL_DAYS)


def _fetch_external_places(
    session: Session,
    query: str,
    limit: int = 5,
    *,
    state: Optional[str] = None,
) -> List[Dict[str, Any]]:
    chain = build_provider_chain()
    if not chain:
        return []

    primary_name = chain[0].name
    state_key = _normalize_nigeria_state(state).lower() if state and state.strip() else "all"
    cache_key = f"{primary_name}:v3:{state_key}:{limit}:{query.strip().lower()}"
    cached = session.get(GeocodeCache, cache_key)
    if _is_cache_fresh(cached):
        return list(cached.results_json)

    proximity = get_state_centroid(state) if state and state.strip() else None
    results: List[Dict[str, Any]] = []
    used_provider = primary_name

    for provider in chain:
        try:
            hits = provider.autocomplete(query, limit=limit, proximity=proximity)
            if hits:
                results = hits
                used_provider = provider.name
                break
        except Exception as exc:
            logger.warning("Geocoding provider %s failed for %r: %s", provider.name, query, exc)
            continue

    if not results:
        return []

    try:
        if cached:
            cached.provider = used_provider
            cached.results_json = results
            cached.created_at = datetime.utcnow()
            session.add(cached)
        else:
            session.add(
                GeocodeCache(
                    query_key=cache_key,
                    provider=used_provider,
                    results_json=results,
                    created_at=datetime.utcnow(),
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


def _load_live_listing_counts(
    session: Session,
) -> Tuple[Dict[str, int], Dict[Tuple[str, str], int]]:
    """Computes state & (state, area) live listing counts using SQL GROUP BY."""
    rows = session.exec(
        select(Property.state, Property.area, func.count(Property.id))
        .where(Property.status.in_(["published", "reserved"]))
        .group_by(Property.state, Property.area)
    ).all()

    state_counts: Dict[str, int] = {}
    area_counts: Dict[Tuple[str, str], int] = {}
    for st, ar, cnt in rows:
        c = int(cnt or 0)
        if st:
            st_l = st.lower()
            state_counts[st_l] = state_counts.get(st_l, 0) + c
            if ar:
                key = (st_l, ar.lower())
                area_counts[key] = area_counts.get(key, 0) + c
    return state_counts, area_counts


def _fuzzy_name_ratio(q: str, candidate: str) -> float:
    if len(q) < 4 or not candidate:
        return 0.0
    # Compare full string and individual words for typo tolerance (e.g. "Gwarimpa" -> "Gwarinpa")
    best = SequenceMatcher(None, q, candidate).ratio()
    if " " in candidate:
        for part in candidate.split():
            if len(part) >= 4:
                best = max(best, SequenceMatcher(None, q, part).ratio())
    return best


def search_places(
    session: Session,
    query: str,
    *,
    limit: int = 8,
    allow_external: bool = True,
    state: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Unified all-Nigeria autocomplete: local 36+FCT+774 LGAs/areas + abstracted geocoder."""
    q = query.strip().lower()
    tokens = re.findall(r"[a-z0-9]+", q)
    state_filter = _normalize_nigeria_state(state).lower() if state and state.strip() else None

    state_counts, area_counts = _load_live_listing_counts(session)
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

        cnt = (
            state_counts.get(state_l, 0)
            if loc.level == "state"
            else area_counts.get((state_l, name_l), 0)
        )

        if not q:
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
            fuzzy_ratio = 0.0
            if not (direct_match or token_match) and len(tokens) == 1 and len(q) >= 4:
                fuzzy_ratio = max(
                    [
                        _fuzzy_name_ratio(q, name_l),
                        *(_fuzzy_name_ratio(q, al) for al in aliases_l),
                    ]
                )
            if not (direct_match or token_match or fuzzy_ratio >= 0.78):
                continue

            if name_l == q or q in aliases_l:
                match_bonus = 60.0
            elif name_l.startswith(q) or any(al.startswith(q) for al in aliases_l):
                match_bonus = 35.0
            elif direct_match:
                match_bonus = 18.0
            elif token_match:
                match_bonus = 24.0
            else:
                match_bonus = 10.0 * fuzzy_ratio

            level_bonus = 8.0 if loc.level == "area" else (6.0 if loc.level == "state" else 2.0)
            score = match_bonus + cnt * 10.0 + level_bonus + (4.0 if loc.is_popular else 0.0)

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
                    "count": cnt,
                    "source": "local",
                },
            )
        )

    scored.sort(key=lambda pair: (-pair[0], pair[1]["label"]))
    local_results: List[Dict[str, Any]] = []
    seen_labels: set[str] = set()
    for _, item in scored:
        key = item["label"].lower()
        if key not in seen_labels:
            seen_labels.add(key)
            local_results.append(item)
            if len(local_results) >= limit:
                break

    if not allow_external or len(q) < 2:
        return local_results[:limit]

    # Always consult the configured external autocomplete provider for >=2 chars so
    # streets, estates, and neighborhoods are never suppressed by local LGA substring hits.
    ext_query = query.strip()
    if state and state.strip() and state.strip().lower() not in q:
        ext_query = f"{ext_query}, {state.strip()}"
    ext = _fetch_external_places(session, ext_query, limit=max(5, limit), state=state)
    if state_filter:
        ext.sort(
            key=lambda item: (0 if (item.get("state") or "").lower() == state_filter else 1)
        )

    street_query = _is_street_or_address_query(q)
    if street_query:
        street_hits = [item for item in ext if item.get("address")]
        other_ext = [item for item in ext if not item.get("address")]
        combined = street_hits + local_results + other_ext
    else:
        # Keep top local inventory / exact matches first, then blend external places
        top_local = local_results[: max(3, limit // 2)]
        rest_local = local_results[len(top_local) :]
        combined = top_local + ext + rest_local

    deduped: List[Dict[str, Any]] = []
    seen_keys: set[Tuple[str, str]] = set()
    for item in combined:
        k = (
            (item.get("label") or "").strip().lower(),
            (item.get("address") or "").strip().lower(),
        )
        if k in seen_keys:
            continue
        seen_keys.add(k)
        deduped.append(item)
        if len(deduped) >= limit:
            break
    return deduped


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
    """Resolves coordinates via the configured provider chain with automatic local DB fallback."""
    resolved: Optional[Dict[str, Any]] = None
    for provider in build_provider_chain():
        try:
            hit = provider.reverse(lat, lng)
            if hit:
                resolved = hit
                break
        except Exception as exc:
            logger.warning("Reverse geocode failed on %s: %s", provider.name, exc)
            continue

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
