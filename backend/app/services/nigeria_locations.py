from difflib import SequenceMatcher
import math
from typing import Any, Dict, List, Optional, Tuple

NIGERIA_LOCATIONS: List[Dict[str, Any]] = [
    {
        "state": "Lagos",
        "cities": [
            {
                "city": "Eti-Osa",
                "areas": [
                    "Ikoyi",
                    "Banana Island",
                    "Victoria Island",
                    "Lekki Phase 1",
                    "Ikate",
                    "Chevron",
                    "Ajah",
                    "VGC",
                    "Oniru",
                ],
            },
            {
                "city": "Ikeja",
                "areas": ["Ikeja GRA", "Maryland"],
            },
            {
                "city": "Lagos Mainland",
                "areas": ["Yaba", "Ebute Metta"],
            },
            {
                "city": "Surulere",
                "areas": ["Surulere"],
            },
            {
                "city": "Kosofe",
                "areas": ["Gbagada", "Magodo Phase 2", "Ogudu"],
            },
        ],
    },
    {
        "state": "Abuja (FCT)",
        "cities": [
            {
                "city": "Abuja Municipal",
                "areas": [
                    "Maitama",
                    "Asokoro",
                    "Guzape",
                    "Wuse II",
                    "Gwarinpa",
                    "Jabi",
                    "Katampe Extension",
                    "Lifecamp",
                ],
            }
        ],
    },
    {
        "state": "Rivers",
        "cities": [
            {
                "city": "Port Harcourt",
                "areas": ["Old GRA", "Peter Odili Road"],
            },
            {
                "city": "Obio/Akpor",
                "areas": ["New GRA", "Woji", "Rumuola"],
            },
        ],
    },
    {
        "state": "Oyo",
        "cities": [
            {
                "city": "Ibadan North",
                "areas": ["Bodija"],
            },
            {
                "city": "Ibadan North-West",
                "areas": ["Jericho GRA"],
            },
            {
                "city": "Lagelu",
                "areas": ["Akobo"],
            },
            {
                "city": "Ibadan South-West",
                "areas": ["Oluyole Estate", "Alalubosa GRA"],
            },
        ],
    },
    {
        "state": "Ogun",
        "cities": [
            {
                "city": "Abeokuta South",
                "areas": ["Oke-Mosan", "Ibara GRA"],
            },
            {
                "city": "Obafemi Owode",
                "areas": ["Mowe-Ofada"],
            },
            {
                "city": "Shagamu",
                "areas": ["Sagamu Interchange"],
            },
        ],
    },
    {
        "state": "Enugu",
        "cities": [
            {
                "city": "Enugu North",
                "areas": ["Independence Layout", "New Haven", "GRA Enugu", "Golf Estate"],
            }
        ],
    },
    {
        "state": "Kano",
        "cities": [
            {
                "city": "Nassarawa",
                "areas": ["Nassarawa GRA", "Bompai"],
            },
            {
                "city": "Tarauni",
                "areas": ["Tarauni"],
            },
        ],
    },
]

LISTING_TYPES: List[Dict[str, str]] = [
    {"value": "buy", "label": "Buy", "description": "Outright residential or investment purchase"},
    {"value": "rent", "label": "Rent", "description": "Annual or multi-year residential lease"},
    {"value": "shortlet", "label": "Shortlet", "description": "Serviced nightly & weekly stays"},
    {"value": "land", "label": "Land", "description": "Titled residential or commercial plots"},
    {"value": "off_plan", "label": "Off-Plan", "description": "New developments under construction"},
    {"value": "commercial", "label": "Commercial", "description": "Office towers, retail & warehouses"},
]

PROPERTY_TYPES: List[Dict[str, str]] = [
    {"value": "duplex", "label": "Duplex"},
    {"value": "detached_house", "label": "Detached House"},
    {"value": "apartment", "label": "Apartment"},
    {"value": "terrace", "label": "Terrace"},
    {"value": "penthouse", "label": "Penthouse"},
    {"value": "studio", "label": "Studio"},
    {"value": "villa", "label": "Villa"},
    {"value": "land_plot", "label": "Land Plot"},
    {"value": "commercial_space", "label": "Commercial Space"},
]

TITLE_DOCUMENT_TYPES: List[Dict[str, str]] = [
    {"value": "c_of_o", "label": "Certificate of Occupancy (C of O)"},
    {"value": "governors_consent", "label": "Governor's Consent"},
    {"value": "deed_of_assignment", "label": "Deed of Assignment"},
    {"value": "gazette", "label": "Official Gazette"},
    {"value": "registered_survey", "label": "Registered Survey Plan"},
    {"value": "excision", "label": "Excision"},
]

FURNISHING_OPTIONS: List[Dict[str, str]] = [
    {"value": "unfurnished", "label": "Unfurnished"},
    {"value": "semi_furnished", "label": "Semi-Furnished"},
    {"value": "furnished", "label": "Fully Furnished"},
]

AMENITIES_CATALOG: List[str] = [
    "24/7 Power Supply",
    "Solar Inverter Hybrid",
    "Gated Estate Security",
    "CCTV Surveillance",
    "Swimming Pool",
    "Fitted Kitchen",
    "Boys' Quarters (BQ)",
    "Smart Home Automation",
    "Elevator",
    "Gym & Wellness",
    "Water Treatment Plant",
    "Cinema Room",
    "Rooftop Terrace",
    "Interlocked Access Road",
    "Ample Parking",
    "Fibre Internet Ready",
]


AREA_COORDINATES: Dict[str, Tuple[float, float]] = {
    # Lagos Island & Eti-Osa
    "Ikoyi": (6.4549, 3.4346),
    "Banana Island": (6.4654, 3.4572),
    "Victoria Island": (6.4281, 3.4219),
    "Lekki Phase 1": (6.4478, 3.4723),
    "Ikate": (6.4375, 3.4978),
    "Chevron": (6.4417, 3.5326),
    "Ajah": (6.4698, 3.5852),
    "VGC": (6.4601, 3.5515),
    "Oniru": (6.4259, 3.4494),
    # Ikeja / Lagos Mainland / Surulere / Kosofe
    "Ikeja GRA": (6.5833, 3.3568),
    "Yaba": (6.5158, 3.3772),
    "Ebute Metta": (6.4892, 3.3847),
    "Surulere": (6.4969, 3.3565),
    "Gbagada": (6.5569, 3.3913),
    "Maryland": (6.5714, 3.3686),
    "Magodo Phase 2": (6.6184, 3.3812),
    "Ogudu": (6.5778, 3.3887),
    # Abuja Municipal
    "Maitama": (9.0882, 7.4934),
    "Asokoro": (9.0479, 7.5155),
    "Guzape": (9.0124, 7.5082),
    "Wuse II": (9.0765, 7.4760),
    "Gwarinpa": (9.1099, 7.4042),
    "Jabi": (9.0643, 7.4241),
    "Katampe Extension": (9.1045, 7.4691),
    "Lifecamp": (9.0738, 7.3924),
    # Port Harcourt
    "Old GRA": (4.7923, 7.0056),
    "New GRA": (4.8242, 6.9998),
    "Peter Odili Road": (4.8031, 7.0432),
    "Woji": (4.8256, 7.0581),
    "Rumuola": (4.8321, 7.0042),
    # Ibadan
    "Bodija": (7.4351, 3.9136),
    "Jericho GRA": (7.3932, 3.8768),
    "Akobo": (7.4418, 3.9472),
    "Oluyole Estate": (7.3596, 3.8548),
    "Alalubosa GRA": (7.3849, 3.8655),
    # Ogun
    "Oke-Mosan": (7.1361, 3.3619),
    "Ibara GRA": (7.1475, 3.3422),
    "Mowe-Ofada": (6.8091, 3.4378),
    "Sagamu Interchange": (6.8422, 3.6463),
    # Enugu
    "Independence Layout": (6.4398, 7.5292),
    "New Haven": (6.4584, 7.5218),
    "GRA Enugu": (6.4631, 7.4951),
    "Golf Estate": (6.4728, 7.4882),
    # Kano
    "Nassarawa GRA": (12.0022, 8.5419),
    "Tarauni": (11.9762, 8.5542),
    "Bompai": (12.0114, 8.5364),
}

POPULAR_AREAS: List[Dict[str, str]] = [
    {"area": "Ikoyi", "city": "Eti-Osa", "state": "Lagos"},
    {"area": "Lekki Phase 1", "city": "Eti-Osa", "state": "Lagos"},
    {"area": "Victoria Island", "city": "Eti-Osa", "state": "Lagos"},
    {"area": "Maitama", "city": "Abuja Municipal", "state": "Abuja (FCT)"},
    {"area": "Guzape", "city": "Abuja Municipal", "state": "Abuja (FCT)"},
    {"area": "Ikeja GRA", "city": "Ikeja", "state": "Lagos"},
    {"area": "Old GRA", "city": "Port Harcourt", "state": "Rivers"},
]


def _all_area_records() -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    for state_entry in NIGERIA_LOCATIONS:
        state_name = state_entry["state"]
        for city_entry in state_entry["cities"]:
            city_name = city_entry["city"]
            for area_name in city_entry["areas"]:
                coords = AREA_COORDINATES.get(area_name)
                records.append(
                    {
                        "area": area_name,
                        "city": city_name,
                        "state": state_name,
                        "latitude": coords[0] if coords else None,
                        "longitude": coords[1] if coords else None,
                    }
                )
    return records


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    return 2 * r * math.asin(math.sqrt(a))


def is_known_area(area: Optional[str]) -> bool:
    if not area:
        return False
    target = area.strip().lower()
    return any(r["area"].lower() == target for r in _all_area_records())


def canonical_area_name(area: Optional[str]) -> Optional[str]:
    if not area:
        return None
    target = area.strip().lower()
    for r in _all_area_records():
        if r["area"].lower() == target:
            return r["area"]
    return None


def suggest_closest_areas(
    query: str,
    limit: int = 5,
    db_locations: Optional[List[Any]] = None,
) -> List[Dict[str, Any]]:
    q = query.strip().lower()
    if not q:
        return POPULAR_AREAS[:limit]

    if db_locations:
        records = [
            {
                "area": getattr(loc, "name", ""),
                "city": getattr(loc, "city", None) or getattr(loc, "state", ""),
                "state": getattr(loc, "state", ""),
            }
            for loc in db_locations
            if getattr(loc, "level", "area") != "state" and getattr(loc, "name", "")
        ]
    else:
        records = _all_area_records()

    scored: List[Tuple[float, Dict[str, Any]]] = []
    for rec in records:
        area_l = rec["area"].lower()
        city_l = (rec["city"] or "").lower()
        state_l = rec["state"].lower()
        ratio = max(
            SequenceMatcher(None, q, area_l).ratio(),
            SequenceMatcher(None, q, f"{area_l} {city_l}").ratio() * 0.9,
            SequenceMatcher(None, q, f"{area_l} {state_l}").ratio() * 0.85,
        )
        if q in area_l or area_l in q:
            ratio += 0.35
        elif q in city_l or q in state_l:
            ratio += 0.15
        scored.append((ratio, rec))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    seen: set[Tuple[str, str]] = set()
    out: List[Dict[str, Any]] = []
    for score, rec in scored:
        key = (rec["state"].lower(), rec["area"].lower())
        if key in seen:
            continue
        seen.add(key)
        out.append(
            {
                "area": rec["area"],
                "city": rec["city"],
                "state": rec["state"],
                "score": round(min(score, 1.0), 3),
            }
        )
        if len(out) >= limit:
            break
    return out


def find_nearest_area(
    lat: float,
    lng: float,
    db_locations: Optional[List[Any]] = None,
) -> Optional[Dict[str, Any]]:
    if db_locations:
        best_area: Optional[Tuple[float, Any]] = None
        best_any: Optional[Tuple[float, Any]] = None
        for loc in db_locations:
            loc_lat = getattr(loc, "latitude", None)
            loc_lng = getattr(loc, "longitude", None)
            if loc_lat is None or loc_lng is None:
                continue
            dist = haversine_km(lat, lng, float(loc_lat), float(loc_lng))
            if best_any is None or dist < best_any[0]:
                best_any = (dist, loc)
            if getattr(loc, "level", "area") != "state" and dist <= 25.0:
                if best_area is None or dist < best_area[0]:
                    best_area = (dist, loc)
        chosen = best_area or best_any
        if chosen:
            dist_km, loc = chosen
            lvl = getattr(loc, "level", "area")
            return {
                "area": None if lvl == "state" else getattr(loc, "name", None),
                "city": getattr(loc, "city", None) or getattr(loc, "state", ""),
                "state": getattr(loc, "state", ""),
                "distance_km": round(dist_km, 1),
            }

    best: Optional[Tuple[float, Dict[str, Any]]] = None
    for rec in _all_area_records():
        if rec["latitude"] is None or rec["longitude"] is None:
            continue
        dist = haversine_km(lat, lng, rec["latitude"], rec["longitude"])
        if best is None or dist < best[0]:
            best = (dist, rec)
    if not best:
        return None
    dist_km, rec = best
    return {
        "area": rec["area"],
        "city": rec["city"],
        "state": rec["state"],
        "distance_km": round(dist_km, 1),
    }


def get_nearby_areas(area: str, limit: int = 5) -> List[Dict[str, Any]]:
    canon = canonical_area_name(area)
    if not canon or canon not in AREA_COORDINATES:
        return []
    lat1, lon1 = AREA_COORDINATES[canon]
    origin_rec = next((r for r in _all_area_records() if r["area"] == canon), None)
    origin_state = origin_rec["state"] if origin_rec else None

    neighbors: List[Tuple[float, Dict[str, Any]]] = []
    for rec in _all_area_records():
        if rec["area"] == canon:
            continue
        if origin_state and rec["state"] != origin_state:
            continue
        if rec["latitude"] is None or rec["longitude"] is None:
            continue
        dist = haversine_km(lat1, lon1, rec["latitude"], rec["longitude"])
        neighbors.append((dist, rec))
    neighbors.sort(key=lambda pair: pair[0])
    result: List[Dict[str, Any]] = []
    for dist_km, rec in neighbors[:limit]:
        # Average urban driving speed ~22 km/h in Nigerian metros, minimum 5 min
        travel_mins = max(5, int(round((dist_km / 22.0) * 60)))
        result.append(
            {
                "area": rec["area"],
                "city": rec["city"],
                "state": rec["state"],
                "distance_km": round(dist_km, 1),
                "travel_time_mins": travel_mins,
            }
        )
    return result


def infer_location_from_text(text: Optional[str]) -> Optional[Dict[str, Optional[str]]]:
    """Extracts a known Nigerian area or state from free-text profile/bio clues."""
    if not text or not text.strip():
        return None
    lower = text.lower()
    # Match longest area names first (e.g. "Lekki Phase 1" before "Lekki" or "Ikate")
    records = sorted(_all_area_records(), key=lambda r: len(r["area"]), reverse=True)
    for rec in records:
        if rec["area"].lower() in lower:
            return {"area": rec["area"], "state": rec["state"]}

    state_aliases = {
        "lagos": "Lagos",
        "abuja": "Abuja (FCT)",
        "fct": "Abuja (FCT)",
        "port harcourt": "Rivers",
        "rivers": "Rivers",
        "ibadan": "Oyo",
        "oyo": "Oyo",
        "ogun": "Ogun",
        "enugu": "Enugu",
        "kano": "Kano",
    }
    for alias, canon_state in state_aliases.items():
        if alias in lower:
            return {"area": None, "state": canon_state}
    return None


def build_live_catalog_payload(
    published_props: List[Any],
    db_locations: Optional[List[Any]] = None,
    db_amenities: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """Builds location catalog enriched with live published/reserved listing counts and DB-wide locations."""
    state_counts: Dict[str, int] = {}
    area_counts: Dict[Tuple[str, str], int] = {}
    state_areas_seen: Dict[str, List[str]] = {}
    known_areas_set = {(r["state"], r["area"]) for r in _all_area_records()}
    extra_areas: Dict[Tuple[str, str], str] = {}

    for prop in published_props:
        st = getattr(prop, "state", "") or ""
        ct = getattr(prop, "city", "") or ""
        ar = getattr(prop, "area", "") or ""
        if st:
            state_counts[st] = state_counts.get(st, 0) + 1
        if st and ar:
            key = (st, ar)
            area_counts[key] = area_counts.get(key, 0) + 1
            areas_list = state_areas_seen.setdefault(st, [])
            if ar not in areas_list:
                areas_list.append(ar)
            if key not in known_areas_set:
                extra_areas[key] = ct

    active_markets = [
        {
            "state": st,
            "listing_count": cnt,
            "areas": state_areas_seen.get(st, [])[:4],
        }
        for st, cnt in sorted(state_counts.items(), key=lambda kv: (-kv[1], kv[0]))
        if cnt > 0
    ]

    popular_set = {p["area"] for p in POPULAR_AREAS}
    searchable: List[Dict[str, Any]] = []
    seen_labels: set[str] = set()

    if db_locations:
        for loc in db_locations:
            lvl = getattr(loc, "level", "area")
            st = getattr(loc, "state", "")
            nm = getattr(loc, "name", "")
            ct = getattr(loc, "city", None)
            lbl = st if lvl == "state" else f"{nm}, {st}"
            lkey = f"{lvl}:{lbl.lower()}"
            if lkey in seen_labels:
                continue
            seen_labels.add(lkey)
            cnt = state_counts.get(st, 0) if lvl == "state" else area_counts.get((st, nm), 0)
            searchable.append(
                {
                    "type": "state" if lvl == "state" else "area",
                    "label": lbl,
                    "area": None if lvl == "state" else nm,
                    "city": ct,
                    "state": st,
                    "count": cnt,
                }
            )
    else:
        for state_entry in NIGERIA_LOCATIONS:
            st = state_entry["state"]
            searchable.append(
                {
                    "type": "state",
                    "label": st,
                    "area": None,
                    "city": None,
                    "state": st,
                    "count": state_counts.get(st, 0),
                }
            )

        for rec in _all_area_records():
            cnt = area_counts.get((rec["state"], rec["area"]), 0)
            searchable.append(
                {
                    "type": "area",
                    "label": f"{rec['area']}, {rec['state']}",
                    "area": rec["area"],
                    "city": rec["city"],
                    "state": rec["state"],
                    "count": cnt,
                }
            )

    for (st, ar), ct in extra_areas.items():
        lbl = f"{ar}, {st}"
        if f"area:{lbl.lower()}" not in seen_labels:
            searchable.append(
                {
                    "type": "area",
                    "label": lbl,
                    "area": ar,
                    "city": ct,
                    "state": st,
                    "count": area_counts.get((st, ar), 0),
                }
            )

    searchable.sort(
        key=lambda item: (
            -int(item["count"]),
            0 if item.get("area") in popular_set else 1,
            0 if item["type"] == "state" else 1,
            str(item["label"]),
        )
    )

    payload = get_catalog_payload()
    if db_locations:
        # Enrich locations hierarchy with all 36 states + FCT for Studio/Admin forms
        state_map: Dict[str, Dict[str, List[str]]] = {}
        for st_entry in NIGERIA_LOCATIONS:
            st_name = st_entry["state"]
            city_map = state_map.setdefault(st_name, {})
            for ct_entry in st_entry["cities"]:
                city_map[ct_entry["city"]] = list(ct_entry["areas"])
        for loc in db_locations:
            st_name = getattr(loc, "state", "")
            lvl = getattr(loc, "level", "")
            nm = getattr(loc, "name", "")
            ct = getattr(loc, "city", None) or st_name
            if not st_name:
                continue
            city_map = state_map.setdefault(st_name, {})
            if lvl == "lga" and nm:
                # Register the official LGA as a city/LGA entry without duplicating it as its own sub-area
                city_map.setdefault(nm, [])
            elif lvl == "area" and nm:
                areas_list = city_map.setdefault(ct, [])
                if nm not in areas_list:
                    areas_list.append(nm)
        payload["locations"] = [
            {
                "state": st_name,
                "cities": [
                    {"city": ct_name, "areas": areas_list}
                    for ct_name, areas_list in city_map.items()
                ],
            }
            for st_name, city_map in sorted(state_map.items())
        ]
    payload["active_markets"] = active_markets
    payload["searchable_locations"] = searchable
    if db_amenities is not None:
        payload["amenities"] = [
            a.name for a in db_amenities if getattr(a, "is_active", True)
        ]
        payload["amenity_items"] = [
            {
                "id": a.id,
                "name": a.name,
                "icon": a.icon,
                "category": a.category,
                "is_active": a.is_active,
                "display_order": a.display_order,
            }
            for a in db_amenities
        ]
    return payload


def get_catalog_payload() -> Dict[str, Any]:
    from .amenity_catalog import DEFAULT_AMENITIES

    return {
        "locations": NIGERIA_LOCATIONS,
        "popular_areas": POPULAR_AREAS,
        "area_coordinates": {
            k: {"latitude": v[0], "longitude": v[1]} for k, v in AREA_COORDINATES.items()
        },
        "listing_types": LISTING_TYPES,
        "property_types": PROPERTY_TYPES,
        "title_document_types": TITLE_DOCUMENT_TYPES,
        "furnishing_options": FURNISHING_OPTIONS,
        "amenities": AMENITIES_CATALOG,
        "amenity_items": [
            {
                "id": f"default-{item['display_order']}",
                "name": item["name"],
                "icon": item["icon"],
                "category": item["category"],
                "is_active": True,
                "display_order": item["display_order"],
            }
            for item in DEFAULT_AMENITIES
        ],
    }
