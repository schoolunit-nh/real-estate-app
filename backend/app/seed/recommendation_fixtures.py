from datetime import datetime, timedelta
from typing import Dict, List

from sqlmodel import Session, select

from ..models.customer_features import SavedProperty, SearchAlert, UserSearchHistory
from ..models.deal import Inspection, Offer
from ..models.property import Property


def seed_recommendation_fixtures(session: Session, now: datetime) -> Dict[str, int]:
    """Idempotently seed recommendation test personas (history, saved homes, alerts, and activity)."""
    counts = {"search_history": 0, "saved": 0, "alerts": 0, "activity": 0}

    # 1. UserSearchHistory personas (u-customer-4, u-customer-5, u-customer-6)
    history_rows = [
        UserSearchHistory(
            id="sh-seed-001",
            user_id="u-customer-4",
            state="Lagos",
            city="Lagos Mainland",
            area="Yaba",
            listing_type="rent",
            max_price=1_500_000,
            query_text="Yaba, Lagos",
            created_at=now - timedelta(hours=6),
        ),
        UserSearchHistory(
            id="sh-seed-002",
            user_id="u-customer-5",
            state="Abuja (FCT)",
            city="Abuja Municipal",
            area="Gwarinpa",
            listing_type="rent",
            max_price=8_000_000,
            query_text="Gwarinpa, Abuja (FCT)",
            created_at=now - timedelta(hours=5),
        ),
        UserSearchHistory(
            id="sh-seed-003",
            user_id="u-customer-6",
            state="Lagos",
            city="Eti-Osa",
            area="Lekki Phase 1",
            listing_type="buy",
            max_price=45_000_000,
            query_text="Lekki Phase 1, Lagos",
            created_at=now - timedelta(hours=4),
        ),
    ]
    for row in history_rows:
        if not session.get(UserSearchHistory, row.id):
            session.add(row)
            counts["search_history"] += 1

    # 2. SavedProperty personas (u-customer-7 -> Surulere, u-customer-8 -> Old GRA)
    surulere_props: List[Property] = session.exec(
        select(Property)
        .where(Property.area == "Surulere", Property.status == "published")
        .order_by(Property.id.asc())
    ).all()[:3]
    old_gra_props: List[Property] = session.exec(
        select(Property)
        .where(Property.area == "Old GRA", Property.status == "published")
        .order_by(Property.id.asc())
    ).all()[:3]

    for idx, prop in enumerate(surulere_props, start=1):
        sid = f"sav-seed-sur-{idx}"
        if not session.get(SavedProperty, sid):
            session.add(
                SavedProperty(
                    id=sid,
                    user_id="u-customer-7",
                    property_id=prop.id,
                    created_at=now - timedelta(days=idx),
                )
            )
            counts["saved"] += 1

    for idx, prop in enumerate(old_gra_props, start=1):
        sid = f"sav-seed-phc-{idx}"
        if not session.get(SavedProperty, sid):
            session.add(
                SavedProperty(
                    id=sid,
                    user_id="u-customer-8",
                    property_id=prop.id,
                    created_at=now - timedelta(days=idx),
                )
            )
            counts["saved"] += 1

    # 3. SearchAlert personas (u-customer-9 -> Ajah, u-customer-10 -> Bodija)
    alerts = [
        SearchAlert(
            id="alert-seed-001",
            user_id="u-customer-9",
            label="Ajah · Buy · Max ₦30M",
            filters_json={
                "area": "Ajah",
                "state": "Lagos",
                "listing_type": "buy",
                "max_price": 30_000_000,
            },
            is_active=True,
            created_at=now - timedelta(days=2),
        ),
        SearchAlert(
            id="alert-seed-002",
            user_id="u-customer-10",
            label="Bodija · Rent · Max ₦3M",
            filters_json={
                "area": "Bodija",
                "state": "Oyo",
                "listing_type": "rent",
                "max_price": 3_000_000,
            },
            is_active=True,
            created_at=now - timedelta(days=2),
        ),
    ]
    for alert in alerts:
        if not session.get(SearchAlert, alert.id):
            session.add(alert)
            counts["alerts"] += 1

    # 4. Past activity persona (u-customer-11 -> Independence Layout, Enugu)
    enugu_prop = session.exec(
        select(Property)
        .where(Property.area == "Independence Layout", Property.status == "published")
        .order_by(Property.id.asc())
    ).first()
    if enugu_prop:
        host_id = enugu_prop.agent_id or enugu_prop.landlord_id or enugu_prop.created_by_id
        if not session.get(Inspection, "insp-act-enugu-1"):
            session.add(
                Inspection(
                    id="insp-act-enugu-1",
                    property_id=enugu_prop.id,
                    customer_id="u-customer-11",
                    host_id=host_id,
                    scheduled_at=now + timedelta(days=2, hours=10),
                    mode="in_person",
                    status="confirmed",
                    notes="Scheduled second viewing of Independence Layout residence.",
                    created_at=now - timedelta(hours=12),
                )
            )
            counts["activity"] += 1
        if not session.get(Offer, "off-act-enugu-1"):
            session.add(
                Offer(
                    id="off-act-enugu-1",
                    property_id=enugu_prop.id,
                    customer_id="u-customer-11",
                    deal_type="rental" if enugu_prop.listing_type == "rent" else "purchase",
                    offered_amount_ngn=enugu_prop.price_ngn,
                    message="Ready to proceed pending final inspection walkthrough.",
                    status="submitted",
                    created_at=now - timedelta(hours=6),
                    updated_at=now - timedelta(hours=6),
                )
            )
            counts["activity"] += 1

    return counts
