from datetime import datetime, timedelta
from typing import List

from sqlalchemy import func
from sqlmodel import Session, select

from ..models.analytics import PropertyFunnelEvent
from ..models.property import Property


def seed_funnel_events(session: Session, now: datetime) -> int:
    """Populate realistic trailing 30-day funnel events once when the table is empty."""
    existing = session.exec(select(func.count(PropertyFunnelEvent.id))).one()
    if int(existing or 0) > 0:
        return 0

    props: List[Property] = session.exec(
        select(Property)
        .where(Property.status.in_(["published", "reserved"]))
        .order_by(Property.views_count.desc(), Property.created_at.desc())
        .limit(24)
    ).all()
    if not props:
        return 0

    events: List[PropertyFunnelEvent] = []
    sources = ["home", "search", "recommended", "similar"]

    for p_idx, prop in enumerate(props):
        # Anchor seeded properties + a broad slice across agent/landlord listings
        base_weight = 3 if prop.id.startswith("prop-") else 1
        impressions_total = 18 * base_weight + ((p_idx * 7) % 15)
        clicks_total = max(4, round(impressions_total * (0.28 + (p_idx % 4) * 0.04)))
        views_total = max(3, round(clicks_total * (0.74 + (p_idx % 3) * 0.05)))

        for idx in range(impressions_total):
            hours_ago = _distributed_hours_ago(idx, impressions_total, p_idx)
            events.append(
                PropertyFunnelEvent(
                    id=f"fevt-seed-i-{p_idx}-{idx}",
                    property_id=prop.id,
                    event_type="impression",
                    source=sources[(p_idx + idx) % len(sources)],
                    session_key=f"seed-sess-{(p_idx + idx) % 40}",
                    created_at=now - timedelta(hours=hours_ago, minutes=(idx * 13) % 59),
                )
            )

        for idx in range(clicks_total):
            hours_ago = _distributed_hours_ago(idx, clicks_total, p_idx)
            events.append(
                PropertyFunnelEvent(
                    id=f"fevt-seed-c-{p_idx}-{idx}",
                    property_id=prop.id,
                    event_type="click",
                    source=sources[(p_idx + idx) % len(sources)],
                    session_key=f"seed-sess-{(p_idx + idx) % 40}",
                    created_at=now - timedelta(hours=hours_ago, minutes=(idx * 17) % 59),
                )
            )

        for idx in range(views_total):
            hours_ago = _distributed_hours_ago(idx, views_total, p_idx)
            events.append(
                PropertyFunnelEvent(
                    id=f"fevt-seed-v-{p_idx}-{idx}",
                    property_id=prop.id,
                    event_type="view",
                    source="detail",
                    session_key=f"seed-sess-{(p_idx + idx) % 40}",
                    created_at=now - timedelta(hours=hours_ago, minutes=(idx * 19) % 59),
                )
            )

    session.add_all(events)
    session.flush()
    return len(events)


def _distributed_hours_ago(idx: int, total: int, offset: int) -> int:
    """Spread events across 24h, 7d, 14d, and 30d so every range preset shows meaningful signal."""
    slot = (idx * 7 + offset * 3) % max(total, 1)
    ratio = slot / max(total, 1)
    if ratio < 0.18:
        return 1 + ((idx + offset) % 21)
    if ratio < 0.45:
        return 24 + ((idx * 11 + offset * 5) % (6 * 24))
    if ratio < 0.72:
        return 7 * 24 + ((idx * 13 + offset * 7) % (7 * 24))
    return 14 * 24 + ((idx * 17 + offset * 9) % (15 * 24))
