from datetime import datetime
from typing import Any, Dict, List

from sqlmodel import Session, select

from ..models.amenity import Amenity
from ..security import new_id

DEFAULT_AMENITIES: List[Dict[str, Any]] = [
    {"name": "24/7 Power Supply", "icon": "zap", "category": "Power & Utilities", "display_order": 1},
    {"name": "Solar Inverter Hybrid", "icon": "sun", "category": "Power & Utilities", "display_order": 2},
    {"name": "Gated Estate Security", "icon": "shield-check", "category": "Security", "display_order": 3},
    {"name": "CCTV Surveillance", "icon": "camera", "category": "Security", "display_order": 4},
    {"name": "Swimming Pool", "icon": "waves", "category": "Leisure & Lifestyle", "display_order": 5},
    {"name": "Fitted Kitchen", "icon": "utensils-crossed", "category": "Interior", "display_order": 6},
    {"name": "Boys' Quarters (BQ)", "icon": "home", "category": "Interior", "display_order": 7},
    {"name": "Smart Home Automation", "icon": "cpu", "category": "Interior", "display_order": 8},
    {"name": "Elevator", "icon": "arrow-up-down", "category": "Building & Access", "display_order": 9},
    {"name": "Gym & Wellness", "icon": "dumbbell", "category": "Leisure & Lifestyle", "display_order": 10},
    {"name": "Water Treatment Plant", "icon": "droplets", "category": "Power & Utilities", "display_order": 11},
    {"name": "Cinema Room", "icon": "film", "category": "Leisure & Lifestyle", "display_order": 12},
    {"name": "Rooftop Terrace", "icon": "sparkles", "category": "Leisure & Lifestyle", "display_order": 13},
    {"name": "Interlocked Access Road", "icon": "route", "category": "Building & Access", "display_order": 14},
    {"name": "Ample Parking", "icon": "car", "category": "Building & Access", "display_order": 15},
    {"name": "Fibre Internet Ready", "icon": "wifi", "category": "Power & Utilities", "display_order": 16},
]


def seed_amenities_if_needed(session: Session, commit: bool = True) -> int:
    """Seed the default amenities catalog once when the amenity table is empty."""
    if session.exec(select(Amenity)).first() is not None:
        return 0

    now = datetime.utcnow()
    for entry in DEFAULT_AMENITIES:
        session.add(
            Amenity(
                id=new_id(),
                name=entry["name"],
                icon=entry["icon"],
                category=entry["category"],
                is_active=True,
                display_order=entry["display_order"],
                created_at=now,
                updated_at=now,
            )
        )

    if commit:
        session.commit()
    else:
        session.flush()
    return len(DEFAULT_AMENITIES)
