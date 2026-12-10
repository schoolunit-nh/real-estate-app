from dataclasses import dataclass
from datetime import datetime, timedelta
import math
import re
from typing import Dict, List, Optional, Tuple

from ..models.property import Property
from ..services.nigeria_locations import (
    AREA_COORDINATES,
    NIGERIA_LOCATIONS,
    haversine_km,
)
from .media import select_gallery

MIN_CATALOG_PRICE_NGN = 300_000
MAX_CATALOG_PRICE_NGN = 50_000_000

_VALID_LOCATIONS: Dict[Tuple[str, str, str], bool] = {}
for _st in NIGERIA_LOCATIONS:
    for _ct in _st["cities"]:
        for _ar in _ct["areas"]:
            _VALID_LOCATIONS[(_st["state"], _ct["city"], _ar)] = True

_STREET_NAMES_BY_STATE: Dict[str, List[str]] = {
    "Lagos": [
        "Admiralty Road",
        "Herbert Macaulay Way",
        "Bode Thomas Crescent",
        "Adebayo Doherty Street",
        "Joel Ogunnaike Close",
        "Freedom Way",
        "Isaac John Lane",
        "Oba Akinjobi Way",
        "Glover Road",
        "Akin Adesola Annex",
    ],
    "Abuja (FCT)": [
        "Gana Street",
        "Aminu Kano Crescent",
        "Shehu Shagari Way",
        "Obafemi Awolowo Way",
        "Yakubu Gowon Crescent",
        "Ahmadu Bello Way",
        "Sani Abacha Avenue",
        "Tafawa Balewa Close",
    ],
    "Rivers": [
        "Forces Avenue",
        "Tombia Extension",
        "Peter Odili Link Road",
        "Tombiah Crescent",
        "Woji Estate Drive",
        "Evo Road",
    ],
    "Oyo": [
        "Awolowo Avenue",
        "Magazine Road",
        "Ring Road Annex",
        "Oba Abimbola Street",
        "Ashi Bodija Close",
        "Onireke Link",
    ],
    "Ogun": [
        "Quarry Road",
        "Ibara Housing Crescent",
        "Kobape Drive",
        "Presidential Boulevard",
        "Lagos-Ibadan Expressway Corridor",
    ],
    "Enugu": [
        "Rangers Avenue",
        "Chime Avenue",
        "Okpara Avenue",
        "Independence Boulevard",
        "Golf Course Drive",
    ],
    "Kano": [
        "Ahmadu Bello Way",
        "Lafia Road",
        "Bompai Industrial Link",
        "Murtala Muhammed Way",
        "Suleiman Crescent",
    ],
}

_RESIDENTIAL_AMENITIES_BUDGET = [
    ["24/7 Power Supply", "Water Treatment Plant", "Gated Estate Security"],
    ["Solar Inverter Hybrid", "Fitted Kitchen", "Ample Parking"],
    ["Interlocked Access Road", "Gated Estate Security", "Fibre Internet Ready"],
    ["Water Treatment Plant", "CCTV Surveillance", "Ample Parking"],
]

_RESIDENTIAL_AMENITIES_MID = [
    ["Solar Inverter Hybrid", "Fitted Kitchen", "Water Treatment Plant", "Gated Estate Security", "Ample Parking"],
    ["24/7 Power Supply", "CCTV Surveillance", "Interlocked Access Road", "Fibre Internet Ready", "Fitted Kitchen"],
    ["Solar Inverter Hybrid", "Boys' Quarters (BQ)", "Water Treatment Plant", "Interlocked Access Road", "Gated Estate Security"],
    ["24/7 Power Supply", "Fitted Kitchen", "Smart Home Automation", "CCTV Surveillance", "Ample Parking"],
]

_COMMERCIAL_AMENITIES = [
    ["24/7 Power Supply", "Fibre Internet Ready", "CCTV Surveillance", "Ample Parking"],
    ["Elevator", "24/7 Power Supply", "Fibre Internet Ready", "Gated Estate Security", "Ample Parking"],
]

_LAND_AMENITIES = [
    ["Interlocked Access Road", "Gated Estate Security"],
    ["Gated Estate Security", "Ample Parking"],
]


@dataclass(frozen=True)
class PropertySpec:
    state: str
    city: str
    area: str
    title: str
    listing_type: str
    property_type: str
    price_ngn: int
    rent_period: str
    bedrooms: int
    bathrooms: int
    area_sqm: int
    furnishing: str
    title_document_type: str
    title_verified: bool
    agent_id: str
    landlord_id: str
    status: str = "published"
    is_featured: bool = False
    floors: int = 1
    parking_spaces: Optional[int] = None
    street: Optional[str] = None
    summary: Optional[str] = None
    description: Optional[str] = None
    amenities: Optional[List[str]] = None


def _round_to_10k(val: float) -> int:
    return int(round(val / 10_000.0) * 10_000)


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return re.sub(r"-{2,}", "-", slug)


def _compute_fees(listing_type: str, price_ngn: int) -> Tuple[int, int, int, int]:
    if listing_type == "rent":
        agency = max(30_000, _round_to_10k(price_ngn * 0.10))
        legal = max(30_000, _round_to_10k(price_ngn * 0.10))
        caution = min(2_000_000, max(30_000, _round_to_10k(price_ngn * 0.10)))
        service_pct = 0.08 if price_ngn >= 1_000_000 else 0.05
        service = max(20_000, _round_to_10k(price_ngn * service_pct))
        return agency, legal, caution, service
    if listing_type == "shortlet":
        caution = 50_000 if price_ngn < 500_000 else 100_000
        return 0, 0, caution, 0
    if listing_type == "commercial":
        agency = max(50_000, _round_to_10k(price_ngn * 0.10))
        legal = max(30_000, _round_to_10k(price_ngn * 0.05))
        caution = max(50_000, _round_to_10k(price_ngn * 0.05))
        service = max(40_000, _round_to_10k(price_ngn * 0.10))
        return agency, legal, caution, service
    if listing_type == "off_plan":
        agency = _round_to_10k(price_ngn * 0.05)
        legal = _round_to_10k(price_ngn * 0.025)
        service = 350_000 if price_ngn >= 20_000_000 else 150_000
        return agency, legal, 0, service
    # buy & land
    agency = _round_to_10k(price_ngn * 0.05)
    legal = _round_to_10k(price_ngn * 0.025)
    return agency, legal, 0, 0


def _jitter_coords(area: str, area_idx: int) -> Tuple[float, float]:
    base_lat, base_lng = AREA_COORDINATES[area]
    angle = area_idx * 2.399963229728653  # golden angle
    radius = 0.0012 + ((area_idx % 5) * 0.0009)  # max ~0.0048 deg (~530m)
    lat = round(base_lat + radius * math.sin(angle), 6)
    lng = round(base_lng + radius * math.cos(angle), 6)
    # Preserve test invariant: no listing within 0.35 km of Mid-Lagoon (6.45, 3.45)
    if haversine_km(lat, lng, 6.45, 3.45) <= 0.35:
        lat = round(base_lat + 0.0045, 6)
        lng = round(base_lng + 0.0045, 6)
    return lat, lng


def _build_summary(spec: PropertySpec) -> str:
    if spec.summary:
        return spec.summary
    if spec.listing_type == "land":
        return f"Verified {spec.area_sqm} mÃ‚Â² dry residential plot in {spec.area}, {spec.state} with clean title documentation."
    if spec.listing_type == "commercial":
        return f"{spec.area_sqm} mÃ‚Â² {spec.property_type.replace('_', ' ')} in {spec.area} with dedicated power backup and parking."
    if spec.listing_type == "shortlet":
        return f"Serviced {spec.bedrooms}-bedroom stay in {spec.area} with 24/7 power, fast Wi-Fi, and gated security."
    if spec.listing_type == "off_plan":
        return f"Milestone-backed {spec.bedrooms}-bedroom {spec.property_type.replace('_', ' ')} development in {spec.area}, {spec.state}."
    bed_label = "Studio" if spec.property_type == "studio" else f"{spec.bedrooms}-bedroom {spec.property_type.replace('_', ' ')}"
    action = "for annual lease" if spec.listing_type == "rent" else "for outright purchase"
    return f"Well-maintained {bed_label} {action} in {spec.area}, {spec.state}."


def _build_description(spec: PropertySpec, street: str) -> str:
    if spec.description:
        return spec.description
    if spec.listing_type == "land":
        return (
            f"Positioned along {street} in {spec.area}, {spec.state}, this {spec.area_sqm} mÃ‚Â² dry parcel "
            f"features beaconed survey boundaries, paved drainage access, and verified title documentation "
            f"ready for immediate residential or mixed-use development."
        )
    if spec.listing_type == "commercial":
        return (
            f"Located off {street} in {spec.area}, this {spec.area_sqm} mÃ‚Â² commercial unit offers open-plan "
            f"flexibility, reliable power infrastructure, fibre readiness, and accessible client parking."
        )
    furn_label = spec.furnishing.replace("_", " ")
    return (
        f"Set within a serene residential pocket off {street} in {spec.area}, {spec.city}, this {furn_label} "
        f"{spec.area_sqm} mÃ‚Â² home offers balanced room proportions, steady water supply, prepaid metering, "
        f"and transparent fee documentation inspected by JajaRent."
    )


def _select_amenities(spec: PropertySpec, idx: int) -> List[str]:
    if spec.amenities is not None:
        return list(spec.amenities)
    if spec.listing_type == "land":
        return list(_LAND_AMENITIES[idx % len(_LAND_AMENITIES)])
    if spec.listing_type == "commercial":
        return list(_COMMERCIAL_AMENITIES[idx % len(_COMMERCIAL_AMENITIES)])
    if spec.price_ngn < 3_500_000:
        return list(_RESIDENTIAL_AMENITIES_BUDGET[idx % len(_RESIDENTIAL_AMENITIES_BUDGET)])
    return list(_RESIDENTIAL_AMENITIES_MID[idx % len(_RESIDENTIAL_AMENITIES_MID)])


def build_catalog_properties(specs: List[PropertySpec], now: datetime) -> List[Property]:
    """Validate and materialize PropertySpec definitions into Property ORM models."""
    results: List[Property] = []
    used_slugs: set[str] = set()
    area_counters: Dict[str, int] = {}

    for idx, spec in enumerate(specs, start=1):
        if not (MIN_CATALOG_PRICE_NGN <= spec.price_ngn <= MAX_CATALOG_PRICE_NGN):
            raise ValueError(
                f"Catalog property #{idx} ({spec.title}) price {spec.price_ngn} is outside Ã¢â€šÂ¦300kÃ¢â‚¬â€œÃ¢â€šÂ¦50M"
            )
        if (spec.state, spec.city, spec.area) not in _VALID_LOCATIONS:
            raise ValueError(
                f"Unknown location tuple: {(spec.state, spec.city, spec.area)}"
            )
        if spec.area not in AREA_COORDINATES:
            raise ValueError(f"Missing coordinates for area: {spec.area}")
        if (
            spec.area == "Ikoyi"
            and spec.listing_type == "buy"
            and spec.bedrooms >= 5
            and spec.price_ngn <= 550_000_000
        ):
            raise ValueError("Violates Closest-Options Ikoyi 5-bed buy <= 550M invariant")

        prop_id = f"prop-cat-{idx:03d}"
        base_slug = _slugify(f"{spec.title}-{spec.area}")
        slug = base_slug if base_slug not in used_slugs else f"{base_slug}-{idx:03d}"
        used_slugs.add(slug)

        area_idx = area_counters.get(spec.area, 0)
        area_counters[spec.area] = area_idx + 1
        lat, lng = _jitter_coords(spec.area, area_idx)

        streets = _STREET_NAMES_BY_STATE.get(spec.state, ["Central Estate Road"])
        street = spec.street or streets[idx % len(streets)]
        plot_no = 4 + ((idx * 7) % 88)
        address = f"No. {plot_no} {street}, {spec.area}, {spec.state}"

        agency_fee, legal_fee, caution_fee, service_charge = _compute_fees(
            spec.listing_type, spec.price_ngn
        )
        gallery = select_gallery(spec.property_type, spec.listing_type, spec.price_ngn, idx)
        images = [item["url"] for item in gallery]

        if spec.parking_spaces is not None:
            parking = spec.parking_spaces
        elif spec.listing_type == "land":
            parking = 0
        elif spec.property_type == "studio":
            parking = 1
        else:
            parking = min(5, max(1, spec.bedrooms))

        toilets = 0 if spec.listing_type == "land" else max(spec.bathrooms, spec.bathrooms + (1 if spec.bedrooms >= 2 else 0))

        days_ago = 1 + ((idx * 3) % 85)
        created_at = now - timedelta(days=days_ago + 2)
        submitted_at = now - timedelta(days=days_ago + 1)
        is_live = spec.status in {"published", "reserved"}
        reviewed_by_id = "u-admin-1" if spec.status in {"published", "reserved", "changes_requested"} else None
        reviewed_at = now - timedelta(days=days_ago) if reviewed_by_id else None
        published_at = now - timedelta(days=days_ago) if is_live else None
        views_count = (45 + (idx * 29) % 460) if is_live else 0
        review_notes = (
            "Please attach updated boundary survey page and brighter living room photos."
            if spec.status == "changes_requested"
            else None
        )

        results.append(
            Property(
                id=prop_id,
                slug=slug,
                title=spec.title,
                summary=_build_summary(spec),
                description=_build_description(spec, street),
                listing_type=spec.listing_type,
                property_type=spec.property_type,
                price_ngn=spec.price_ngn,
                rent_period=spec.rent_period,
                agency_fee_ngn=agency_fee,
                legal_fee_ngn=legal_fee,
                caution_fee_ngn=caution_fee,
                service_charge_ngn=service_charge,
                state=spec.state,
                city=spec.city,
                area=spec.area,
                address=address,
                latitude=lat,
                longitude=lng,
                bedrooms=spec.bedrooms,
                bathrooms=spec.bathrooms,
                toilets=toilets,
                parking_spaces=parking,
                floors=spec.floors,
                area_sqm=spec.area_sqm,
                furnishing=spec.furnishing,
                amenities=_select_amenities(spec, idx),
                images=images,
                gallery=gallery,
                title_document_type=spec.title_document_type,
                title_document_url="https://jajarent.com/docs/sample-title.pdf" if spec.title_verified else None,
                title_verified=spec.title_verified,
                created_by_id=spec.agent_id,
                landlord_id=spec.landlord_id,
                agent_id=spec.agent_id,
                status=spec.status,
                review_notes=review_notes,
                reviewed_by_id=reviewed_by_id,
                reviewed_at=reviewed_at,
                submitted_at=None if spec.status == "draft" else submitted_at,
                published_at=published_at,
                is_featured=spec.is_featured,
                views_count=views_count,
                created_at=created_at,
                updated_at=reviewed_at or created_at,
            )
        )

    return results
