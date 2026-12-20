from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Literal, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlmodel import Session, or_, select

from ..config import get_settings
from ..database import get_session
from ..models.analytics import PropertyFunnelEvent
from ..models.deal import Inspection, Offer, Transaction
from ..models.kyc import AdvertiserKycSubmission
from ..models.ops import OpsReviewCase
from ..models.payment import Payment
from ..models.property import Property
from ..models.user import User
from ..rbac import get_optional_user, require_permission
from ..security import new_id, utc_now
from ..services.notifications import get_email_provider, resolve_email_from

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _month_buckets(now: datetime, months: int = 12) -> List[tuple]:
    """Return (year, month) tuples for the trailing `months` calendar months, oldest first."""
    buckets: List[tuple] = []
    year, month = now.year, now.month
    for _ in range(months):
        buckets.append((year, month))
        month -= 1
        if month == 0:
            month = 12
            year -= 1
    return list(reversed(buckets))


@router.get("/admin")
def get_admin_analytics(
    _: User = Depends(require_permission("dashboard.admin")),
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    status_rows = session.exec(
        select(Property.status, func.count(Property.id)).group_by(Property.status)
    ).all()
    state_rows = session.exec(
        select(Property.state, func.count(Property.id)).group_by(Property.state)
    ).all()
    status_counts: Dict[str, int] = defaultdict(int, {st: int(cnt) for st, cnt in status_rows})

    gmv_ngn, closed_deals_count = session.exec(
        select(func.coalesce(func.sum(Transaction.total_paid_ngn), 0), func.count(Transaction.id))
    ).one()
    pending_verification_offers = session.exec(
        select(func.count(Offer.id)).where(Offer.status == "payment_pending_verification")
    ).one()
    total_users = session.exec(select(func.count(User.id))).one()
    total_views = session.exec(select(func.coalesce(func.sum(Property.views_count), 0))).one()

    now = datetime.utcnow()
    since_30d = now - timedelta(days=30)
    role_rows = session.exec(select(User.role, func.count(User.id)).group_by(User.role)).all()
    role_counts: Dict[str, int] = defaultdict(int, {r: int(c) for r, c in role_rows})
    new_users_30d = session.exec(
        select(func.count(User.id)).where(User.created_at >= since_30d)
    ).one()
    new_listings_30d = session.exec(
        select(func.count(Property.id)).where(Property.created_at >= since_30d)
    ).one()
    type_rows = session.exec(
        select(Property.listing_type, func.count(Property.id)).group_by(Property.listing_type)
    ).all()
    kyc_pending = session.exec(
        select(func.count(AdvertiserKycSubmission.id)).where(
            AdvertiserKycSubmission.status == "pending_manual_review"
        )
    ).one()
    ops_open = session.exec(
        select(func.count(OpsReviewCase.id)).where(OpsReviewCase.status == "open")
    ).one()
    payments_flagged = session.exec(
        select(func.count(Payment.id)).where(Payment.reconciliation_status == "flagged")
    ).one()

    # Trailing 12-month activity: listings created vs. published, and closed ledger volume.
    buckets = _month_buckets(now)
    window_start = datetime(buckets[0][0], buckets[0][1], 1)
    series: Dict[tuple, Dict[str, int]] = {
        b: {"listings_created": 0, "listings_published": 0, "deals_closed": 0, "gmv_ngn": 0}
        for b in buckets
    }
    for created_at, published_at in session.exec(
        select(Property.created_at, Property.published_at).where(
            or_(Property.created_at >= window_start, Property.published_at >= window_start)
        )
    ).all():
        if created_at and (created_at.year, created_at.month) in series:
            series[(created_at.year, created_at.month)]["listings_created"] += 1
        if published_at and (published_at.year, published_at.month) in series:
            series[(published_at.year, published_at.month)]["listings_published"] += 1
    for closed_at, total_paid in session.exec(
        select(Transaction.closed_at, Transaction.total_paid_ngn).where(
            Transaction.closed_at >= window_start
        )
    ).all():
        key = (closed_at.year, closed_at.month)
        if key in series:
            series[key]["deals_closed"] += 1
            series[key]["gmv_ngn"] += int(total_paid or 0)

    return {
        "gmv_ngn": int(gmv_ngn or 0),
        "closed_deals_count": int(closed_deals_count or 0),
        "pending_review_count": status_counts["pending_review"],
        "pending_deal_verifications": int(pending_verification_offers or 0),
        "published_count": status_counts["published"],
        "draft_count": status_counts["draft"],
        "sold_or_rented_count": status_counts["sold"] + status_counts["rented"],
        "total_users": int(total_users or 0),
        "total_views": int(total_views or 0),
        "status_breakdown": dict(status_counts),
        "state_breakdown": [
            {"state": k, "count": int(v)} for k, v in sorted(state_rows, key=lambda pair: pair[0])
        ],
        "role_breakdown": {
            role: role_counts[role] for role in ("admin", "landlord", "agent", "customer")
        },
        "new_users_30d": int(new_users_30d or 0),
        "new_listings_30d": int(new_listings_30d or 0),
        "listing_type_breakdown": [
            {"listing_type": k, "count": int(v)}
            for k, v in sorted(type_rows, key=lambda pair: -int(pair[1]))
        ],
        "kyc_pending_count": int(kyc_pending or 0),
        "ops_open_count": int(ops_open or 0) + int(payments_flagged or 0),
        "payments_flagged_reconciliation": int(payments_flagged or 0),
        "monthly_series": [
            {"label": MONTH_LABELS[m - 1], "year": y, "month": m, **series[(y, m)]}
            for (y, m) in buckets
        ],
    }


@router.get("/studio")
def get_studio_analytics(
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    props = session.exec(
        select(Property).where(
            or_(
                Property.created_by_id == user.id,
                Property.landlord_id == user.id,
                Property.agent_id == user.id,
            )
        )
    ).all()
    prop_ids = [p.id for p in props]
    status_counts: Dict[str, int] = defaultdict(int)
    for p in props:
        status_counts[p.status] += 1

    offers = (
        session.exec(select(Offer).where(Offer.property_id.in_(prop_ids))).all()
        if prop_ids
        else []
    )
    inspections = session.exec(
        select(Inspection).where(Inspection.host_id == user.id)
    ).all()
    txns = (
        session.exec(
            select(Transaction).where(
                or_(Transaction.agent_id == user.id, Transaction.landlord_id == user.id)
            )
        ).all()
    )

    total_views = sum(p.views_count for p in props)
    portfolio_value_ngn = sum(p.price_ngn for p in props if p.status == "published")
    closed_volume_ngn = sum(t.total_paid_ngn for t in txns)

    return {
        "total_listings": len(props),
        "draft_count": status_counts["draft"],
        "pending_review_count": status_counts["pending_review"],
        "changes_requested_count": status_counts["changes_requested"],
        "published_count": status_counts["published"],
        "closed_count": status_counts["sold"] + status_counts["rented"],
        "total_views": total_views,
        "portfolio_value_ngn": portfolio_value_ngn,
        "closed_volume_ngn": closed_volume_ngn,
        "active_offers_count": sum(
            1 for o in offers if o.status in {"submitted", "accepted", "payment_pending_verification"}
        ),
        "upcoming_inspections_count": sum(
            1
            for i in inspections
            if i.status
            in {
                "pending_advertiser",
                "requested",
                "awaiting_payment",
                "payment_failed",
                "paid",
                "confirmed",
            }
        ),
    }



@router.get("/integrations")
def get_admin_integrations(
    _: User = Depends(require_permission("dashboard.admin")),
) -> Dict[str, Any]:
    """Return safe, secret-free status of all backend third-party services currently in use."""
    settings = get_settings()

    db_url = settings.database_url or ""
    if db_url.startswith("sqlite"):
        db_provider = "SQLite (Local File)"
        db_status = "fallback"
        db_detail = db_url.replace("sqlite:///", "")
    else:
        parsed = urlparse(db_url)
        db_provider = "PostgreSQL"
        db_status = "connected"
        db_detail = f"{parsed.hostname or 'configured-host'}{parsed.path or ''}"

    paystack_ready = bool((settings.paystack_secret_key or "").strip())
    mono_ready = bool((settings.mono_secret_key or "").strip())
    email_provider = get_email_provider(settings)
    email_sender = resolve_email_from(settings, email_provider.provider_key)
    fcm_ready = bool((settings.firebase_credentials_json or "").strip())

    from ..services.geocoder import build_provider_chain

    geo_provider = (settings.geocode_provider or "photon").strip().lower()
    geo_chain = build_provider_chain(settings)
    chain_names = [p.name for p in geo_chain]
    if geo_provider == "none":
        geo_ready = False
        geo_status = "unconfigured"
        geo_label = "Disabled (Local Catalog Only)"
    elif geo_chain:
        primary_name = chain_names[0]
        label_map = {
            "mapbox": "Mapbox Geocoding v6",
            "google": "Google Places Autocomplete",
            "photon": "Photon + Nominatim (OSM Free)",
        }
        geo_label = label_map.get(primary_name, primary_name)
        if geo_provider in {"mapbox", "google"} and primary_name != geo_provider:
            geo_ready = False
            geo_status = "fallback"
        else:
            geo_ready = True
            geo_status = "connected"
    else:
        geo_ready = False
        geo_status = "fallback"
        geo_label = "Local Catalog Fallback"

    cdn_configured = bool((settings.cdn_base_url or "").strip())

    services: List[Dict[str, Any]] = [
        {
            "key": "geocoding",
            "name": "Geocoding & Places Autocomplete",
            "category": "Map & Location",
            "provider": geo_label,
            "status": geo_status,
            "summary": (
                "Abstracted Nigerian street, estate & landmark autocomplete with automatic provider fallback and 7-day GeocodeCache."
                if geo_status == "connected"
                else "Primary provider key missing; automatically running via fallback chain."
            ),
            "details": [
                {"label": "Configured Provider", "value": geo_provider.upper()},
                {"label": "Active Failover Chain", "value": " -> ".join(chain_names) or "local"},
                {"label": "Primary Key Present", "value": "Yes" if geo_ready else "No / Fallback active"},
            ],
            "env_vars": ["REALESTATE_GEOCODE_PROVIDER", "REALESTATE_GOOGLE_MAPS_API_KEY", "REALESTATE_MAPBOX_TOKEN"],
        },
        {
            "key": "paystack",
            "name": "Paystack Payments",
            "category": "Payments & Verification",
            "provider": "Paystack",
            "status": "connected" if paystack_ready else "unconfigured",
            "summary": (
                "Active for Featured (₦25,000) and Premium (₦50,000) sale promotions. Rentals & basic sales stay free."
                if paystack_ready
                else "Not configured — paid sale promotions return HTTP 503 (no demo bypass)."
            ),
            "details": [
                {"label": "Secret Key", "value": "Configured" if paystack_ready else "Missing"},
                {"label": "Public Key", "value": "Configured" if (settings.paystack_public_key or "").strip() else "Not set"},
                {"label": "Callback URL", "value": settings.paystack_callback_url or "Default"},
            ],
            "env_vars": [
                "REALESTATE_PAYSTACK_SECRET_KEY",
                "REALESTATE_PAYSTACK_PUBLIC_KEY",
                "REALESTATE_PAYSTACK_CALLBACK_URL",
            ],
        },
        {
            "key": "mono_kyc",
            "name": "Mono Identity Verification (KYC)",
            "category": "Payments & Verification",
            "provider": "Mono Identity API" if mono_ready else "Manual Admin Fallback",
            "status": "connected" if mono_ready else "fallback",
            "summary": (
                "Automated NIN/BVN/Passport/CAC advertiser lookup active; falls back to manual review on error."
                if mono_ready
                else "Mono key not set — advertiser KYC automatically queues for 3-business-day manual admin review."
            ),
            "details": [
                {"label": "Secret Key", "value": "Configured" if mono_ready else "Not set"},
                {"label": "Base URL", "value": settings.mono_base_url},
            ],
            "env_vars": ["REALESTATE_MONO_SECRET_KEY", "REALESTATE_MONO_BASE_URL"],
        },
        {
            "key": "resend",
            "name": "Transactional Email",
            "category": "Messaging & Push",
            "provider": email_provider.display_name,
            "status": (
                "connected"
                if email_provider.is_live
                else "unconfigured"
                if email_provider.provider_key == "none"
                else "fallback"
            ),
            "summary": (
                f"Sending live emails via SMTP ({settings.smtp_host}:{settings.smtp_port})."
                if email_provider.provider_key == "smtp"
                else "Sending live emails via Resend for alerts, viewing notices, and ops updates."
                if email_provider.provider_key == "resend"
                else "Email delivery disabled (REALESTATE_EMAIL_PROVIDER=none)."
                if email_provider.provider_key == "none"
                else "Neither SMTP nor Resend is configured — emails are simulated and recorded in NotificationDeliveryLog."
            ),
            "details": (
                [
                    {"label": "SMTP Host", "value": (settings.smtp_host or "").strip()},
                    {"label": "SMTP Port", "value": str(settings.smtp_port)},
                    {
                        "label": "Security",
                        "value": (
                            "SSL/TLS"
                            if settings.smtp_use_ssl
                            else "STARTTLS"
                            if settings.smtp_use_tls
                            else "Plain"
                        ),
                    },
                    {"label": "Sender Address", "value": email_sender},
                ]
                if email_provider.provider_key == "smtp"
                else [
                    {"label": "Sender Address", "value": email_sender},
                    {
                        "label": "API Key",
                        "value": "Configured" if (settings.resend_api_key or "").strip() else "Missing",
                    },
                ]
            ),
            "env_vars": [
                "REALESTATE_EMAIL_PROVIDER",
                "REALESTATE_EMAIL_FROM",
                "REALESTATE_SMTP_HOST",
                "REALESTATE_SMTP_PORT",
                "REALESTATE_SMTP_USERNAME",
                "REALESTATE_SMTP_PASSWORD",
                "REALESTATE_SMTP_USE_SSL",
                "REALESTATE_SMTP_USE_TLS",
                "REALESTATE_RESEND_API_KEY",
                "REALESTATE_RESEND_FROM_EMAIL",
            ],
        },
        {
            "key": "fcm",
            "name": "Push Notifications (Server)",
            "category": "Messaging & Push",
            "provider": "Firebase Cloud Messaging (FCM)",
            "status": "connected" if fcm_ready else "unconfigured",
            "summary": (
                "Firebase Admin SDK credentials configured for web & mobile push delivery."
                if fcm_ready
                else "Not configured — push delivery is skipped cleanly while in-app notifications stay active."
            ),
            "details": [
                {"label": "Service Account", "value": "Configured" if fcm_ready else "Not set"},
            ],
            "env_vars": ["REALESTATE_FIREBASE_CREDENTIALS_JSON"],
        },
        {
            "key": "database",
            "name": "Primary Database",
            "category": "Infrastructure & Storage",
            "provider": db_provider,
            "status": db_status,
            "summary": (
                "Connected to PostgreSQL with Alembic schema management."
                if db_status == "connected"
                else "Running on local SQLite development file."
            ),
            "details": [
                {"label": "Target", "value": db_detail},
                {"label": "Demo Seeding", "value": "Enabled (Dev)" if settings.seed_demo_data else "Disabled (Prod Safe)"},
            ],
            "env_vars": ["REALESTATE_DATABASE_URL", "REALESTATE_SEED_DEMO_DATA"],
        },
        {
            "key": "storage",
            "name": "Media & Document Storage",
            "category": "Infrastructure & Storage",
            "provider": "CDN / Object Storage" if cdn_configured else "Local Disk (/uploads)",
            "status": "connected" if cdn_configured else "fallback",
            "summary": (
                "Property photos and certificates are served via configured CDN base URL."
                if cdn_configured
                else "Storing WebP media & uploads on local backend disk (recommended: S3/R2 for production)."
            ),
            "details": [
                {"label": "CDN Base URL", "value": settings.cdn_base_url or "Not configured (Local /uploads)"},
            ],
            "env_vars": ["REALESTATE_CDN_BASE_URL", "REALESTATE_UPLOADS_DIR"],
        },
    ]

    return {
        "app_name": settings.app_name,
        "app_version": settings.app_version,
        "services": services,
    }


class FunnelEventIn(BaseModel):
    property_id: str
    event_type: Literal["impression", "click", "view"]
    source: str = Field(default="feed", max_length=32)
    session_key: Optional[str] = Field(default=None, max_length=64)


class FunnelEventBatchIn(BaseModel):
    events: List[FunnelEventIn] = Field(default_factory=list, max_length=50)


@router.post("/events")
def record_funnel_events(
    payload: FunnelEventBatchIn,
    current_user: Optional[User] = Depends(get_optional_user),
    session: Session = Depends(get_session),
) -> Dict[str, int]:
    if not payload.events:
        return {"recorded": 0}

    prop_ids = {item.property_id for item in payload.events if item.property_id}
    if not prop_ids:
        return {"recorded": 0}

    valid_ids = set(
        session.exec(
            select(Property.id).where(
                Property.id.in_(prop_ids),
                Property.status.in_(["published", "reserved"]),
            )
        ).all()
    )
    if not valid_ids:
        return {"recorded": 0}

    now = utc_now()
    viewer_id = current_user.id if current_user else None
    rows: List[PropertyFunnelEvent] = []
    for item in payload.events[:50]:
        if item.property_id not in valid_ids:
            continue
        rows.append(
            PropertyFunnelEvent(
                id=f"fevt-{new_id()}",
                property_id=item.property_id,
                event_type=item.event_type,
                source=(item.source or "feed").strip()[:32] or "feed",
                viewer_id=viewer_id,
                session_key=(item.session_key or "").strip()[:64] or None,
                created_at=now,
            )
        )

    if rows:
        session.add_all(rows)
        session.commit()
    return {"recorded": len(rows)}


def _safe_pct(numerator: int, denominator: int) -> float:
    if denominator <= 0:
        return 0.0
    return round((numerator / denominator) * 100.0, 1)


def _delta_pct(current: int, previous: int) -> Optional[float]:
    if previous <= 0:
        return None
    return round(((current - previous) / previous) * 100.0, 1)


def _resolve_funnel_window(
    *,
    range_key: str,
    start_date: Optional[str],
    end_date: Optional[str],
    allow_custom: bool,
) -> tuple[str, datetime, datetime, datetime, str]:
    now = utc_now()
    normalized = (range_key or "30d").strip().lower()
    preset_hours = {
        "24h": (24, "Last 24 hours"),
        "7d": (7 * 24, "Last 7 days"),
        "14d": (14 * 24, "Last 14 days"),
        "30d": (30 * 24, "Last 30 days"),
    }

    if normalized == "custom":
        if not allow_custom:
            raise HTTPException(
                status_code=403,
                detail="Custom date ranges are only available in Admin analytics.",
            )
        if not start_date or not end_date:
            raise HTTPException(
                status_code=400,
                detail="Both start_date and end_date are required for a custom range.",
            )
        try:
            parsed_start = date.fromisoformat(start_date.strip())
            parsed_end = date.fromisoformat(end_date.strip())
        except ValueError as exc:
            raise HTTPException(
                status_code=400,
                detail="Dates must follow YYYY-MM-DD format.",
            ) from exc
        if parsed_end < parsed_start:
            raise HTTPException(
                status_code=400,
                detail="End date must be on or after start date.",
            )
        if (parsed_end - parsed_start).days > 365:
            raise HTTPException(
                status_code=400,
                detail="Custom date range cannot exceed 365 days.",
            )
        window_start = datetime(parsed_start.year, parsed_start.month, parsed_start.day, 0, 0, 0)
        window_end = datetime(parsed_end.year, parsed_end.month, parsed_end.day, 23, 59, 59, 999999)
        duration = window_end - window_start
        prev_start = window_start - duration - timedelta(microseconds=1)
        range_label = f"{parsed_start.strftime('%d %b %Y')} - {parsed_end.strftime('%d %b %Y')}"
        return ("custom", window_start, window_end, prev_start, range_label)

    if normalized not in preset_hours:
        raise HTTPException(
            status_code=400,
            detail="Range must be one of 24h, 7d, 14d, 30d, or custom.",
        )

    hours, label = preset_hours[normalized]
    delta = timedelta(hours=hours)
    window_end = now
    window_start = now - delta
    prev_start = window_start - delta
    return (normalized, window_start, window_end, prev_start, label)


def _build_buckets(
    window_start: datetime,
    window_end: datetime,
    range_key: str,
) -> tuple[List[Dict[str, Any]], Any]:
    span_hours = (window_end - window_start).total_seconds() / 3600.0
    if range_key == "24h" or span_hours <= 36.0:
        bucket_step = timedelta(hours=2)
        buckets: List[Dict[str, Any]] = []
        cursor = window_start
        while cursor < window_end:
            b_end = min(window_end, cursor + bucket_step)
            buckets.append(
                {
                    "label": cursor.strftime("%H:00"),
                    "start": cursor,
                    "end": b_end,
                    "impressions": 0,
                    "clicks": 0,
                    "views": 0,
                    "inspections": 0,
                    "offers": 0,
                    "conversions": 0,
                }
            )
            cursor = cursor + bucket_step
        if not buckets:
            buckets.append(
                {
                    "label": window_start.strftime("%H:00"),
                    "start": window_start,
                    "end": window_end,
                    "impressions": 0,
                    "clicks": 0,
                    "views": 0,
                    "inspections": 0,
                    "offers": 0,
                    "conversions": 0,
                }
            )

        def locate_2h(dt: datetime) -> int:
            idx = int((dt - window_start).total_seconds() // 7200)
            return max(0, min(len(buckets) - 1, idx))

        return buckets, locate_2h

    total_days = (window_end.date() - window_start.date()).days + 1
    step_days = 1 if total_days <= 31 else 7
    start_day = datetime(window_start.year, window_start.month, window_start.day)
    end_day = datetime(window_end.year, window_end.month, window_end.day, 23, 59, 59, 999999)
    buckets = []
    cursor = start_day
    while cursor <= end_day:
        next_cursor = cursor + timedelta(days=step_days)
        buckets.append(
            {
                "label": cursor.strftime("%d %b"),
                "start": cursor,
                "end": next_cursor,
                "impressions": 0,
                "clicks": 0,
                "views": 0,
                "inspections": 0,
                "offers": 0,
                "conversions": 0,
            }
        )
        cursor = next_cursor

    def locate_day(dt: datetime) -> int:
        idx = int((dt - start_day).days // step_days)
        return max(0, min(len(buckets) - 1, idx))

    return buckets, locate_day


def _compute_funnel(
    session: Session,
    *,
    scope: str,
    scoped_property_ids: Optional[List[str]],
    range_key: str,
    start_date: Optional[str],
    end_date: Optional[str],
    listing_type: Optional[str],
    allow_custom: bool,
) -> Dict[str, Any]:
    resolved_range, window_start, window_end, prev_start, range_label = _resolve_funnel_window(
        range_key=range_key,
        start_date=start_date,
        end_date=end_date,
        allow_custom=allow_custom,
    )

    prop_stmt = select(Property)
    if scoped_property_ids is not None:
        if not scoped_property_ids:
            target_props: List[Property] = []
        else:
            prop_stmt = prop_stmt.where(Property.id.in_(scoped_property_ids))
            if listing_type:
                prop_stmt = prop_stmt.where(Property.listing_type == listing_type)
            target_props = session.exec(prop_stmt).all()
    else:
        if listing_type:
            prop_stmt = prop_stmt.where(Property.listing_type == listing_type)
        target_props = session.exec(prop_stmt).all()

    prop_map: Dict[str, Property] = {p.id: p for p in target_props}
    target_ids = list(prop_map.keys())
    buckets, locate_bucket = _build_buckets(window_start, window_end, resolved_range)

    curr = {
        "impressions": 0,
        "clicks": 0,
        "views": 0,
        "inspections": 0,
        "offers": 0,
        "closed_deals": 0,
        "closed_volume_ngn": 0,
    }
    prev = {
        "impressions": 0,
        "clicks": 0,
        "views": 0,
        "inspections": 0,
        "offers": 0,
    }
    by_prop: Dict[str, Dict[str, int]] = defaultdict(
        lambda: {"impressions": 0, "clicks": 0, "views": 0, "inspections": 0, "offers": 0}
    )

    if target_ids:
        events = session.exec(
            select(PropertyFunnelEvent).where(
                PropertyFunnelEvent.property_id.in_(target_ids),
                PropertyFunnelEvent.created_at >= prev_start,
                PropertyFunnelEvent.created_at <= window_end,
            )
        ).all()
        for evt in events:
            in_current = window_start <= evt.created_at <= window_end
            in_prev = prev_start <= evt.created_at < window_start
            if evt.event_type == "impression":
                if in_current:
                    curr["impressions"] += 1
                    by_prop[evt.property_id]["impressions"] += 1
                    buckets[locate_bucket(evt.created_at)]["impressions"] += 1
                elif in_prev:
                    prev["impressions"] += 1
            elif evt.event_type == "click":
                if in_current:
                    curr["clicks"] += 1
                    by_prop[evt.property_id]["clicks"] += 1
                    buckets[locate_bucket(evt.created_at)]["clicks"] += 1
                elif in_prev:
                    prev["clicks"] += 1
            elif evt.event_type == "view":
                if in_current:
                    curr["views"] += 1
                    by_prop[evt.property_id]["views"] += 1
                    buckets[locate_bucket(evt.created_at)]["views"] += 1
                elif in_prev:
                    prev["views"] += 1

        insp_rows = session.exec(
            select(Inspection.property_id, Inspection.created_at).where(
                Inspection.property_id.in_(target_ids),
                Inspection.created_at >= prev_start,
                Inspection.created_at <= window_end,
            )
        ).all()
        for pid, created_at in insp_rows:
            if window_start <= created_at <= window_end:
                curr["inspections"] += 1
                by_prop[pid]["inspections"] += 1
                b_idx = locate_bucket(created_at)
                buckets[b_idx]["inspections"] += 1
                buckets[b_idx]["conversions"] += 1
            elif prev_start <= created_at < window_start:
                prev["inspections"] += 1

        offer_rows = session.exec(
            select(Offer.property_id, Offer.created_at).where(
                Offer.property_id.in_(target_ids),
                Offer.created_at >= prev_start,
                Offer.created_at <= window_end,
            )
        ).all()
        for pid, created_at in offer_rows:
            if window_start <= created_at <= window_end:
                curr["offers"] += 1
                by_prop[pid]["offers"] += 1
                b_idx = locate_bucket(created_at)
                buckets[b_idx]["offers"] += 1
                buckets[b_idx]["conversions"] += 1
            elif prev_start <= created_at < window_start:
                prev["offers"] += 1

        txn_rows = session.exec(
            select(Transaction.total_paid_ngn).where(
                Transaction.property_id.in_(target_ids),
                Transaction.closed_at >= window_start,
                Transaction.closed_at <= window_end,
            )
        ).all()
        curr["closed_deals"] = len(txn_rows)
        curr["closed_volume_ngn"] = sum(int(val or 0) for val in txn_rows)

    conversions = curr["inspections"] + curr["offers"]
    prev_conversions = prev["inspections"] + prev["offers"]

    top_rows: List[Dict[str, Any]] = []
    for pid, prop in prop_map.items():
        stats = by_prop.get(pid)
        if not stats:
            continue
        p_conv = stats["inspections"] + stats["offers"]
        if (
            stats["impressions"] == 0
            and stats["clicks"] == 0
            and stats["views"] == 0
            and p_conv == 0
        ):
            continue
        top_rows.append(
            {
                "property_id": prop.id,
                "slug": prop.slug,
                "title": prop.title,
                "area": prop.area,
                "state": prop.state,
                "listing_type": prop.listing_type,
                "price_ngn": prop.price_ngn,
                "impressions": stats["impressions"],
                "clicks": stats["clicks"],
                "views": stats["views"],
                "inspections": stats["inspections"],
                "offers": stats["offers"],
                "conversions": p_conv,
                "ctr_pct": _safe_pct(stats["clicks"], stats["impressions"]),
                "conversion_rate_pct": _safe_pct(p_conv, stats["views"]),
            }
        )
    top_rows.sort(
        key=lambda r: (r["conversions"], r["views"], r["clicks"], r["impressions"]),
        reverse=True,
    )

    return {
        "scope": scope,
        "range": resolved_range,
        "range_label": range_label,
        "start_date": window_start.strftime("%Y-%m-%d"),
        "end_date": window_end.strftime("%Y-%m-%d"),
        "listing_type": listing_type or "all",
        "stages": {
            "impressions": {
                "count": curr["impressions"],
                "previous_count": prev["impressions"],
                "delta_pct": _delta_pct(curr["impressions"], prev["impressions"]),
            },
            "clicks": {
                "count": curr["clicks"],
                "previous_count": prev["clicks"],
                "delta_pct": _delta_pct(curr["clicks"], prev["clicks"]),
            },
            "views": {
                "count": curr["views"],
                "previous_count": prev["views"],
                "delta_pct": _delta_pct(curr["views"], prev["views"]),
            },
            "inspections": {
                "count": curr["inspections"],
                "previous_count": prev["inspections"],
                "delta_pct": _delta_pct(curr["inspections"], prev["inspections"]),
            },
            "offers": {
                "count": curr["offers"],
                "previous_count": prev["offers"],
                "delta_pct": _delta_pct(curr["offers"], prev["offers"]),
            },
            "conversions": {
                "count": conversions,
                "previous_count": prev_conversions,
                "delta_pct": _delta_pct(conversions, prev_conversions),
            },
            "closed_deals": curr["closed_deals"],
            "closed_volume_ngn": curr["closed_volume_ngn"],
        },
        "rates": {
            "ctr_pct": _safe_pct(curr["clicks"], curr["impressions"]),
            "click_to_view_pct": _safe_pct(curr["views"], curr["clicks"]),
            "view_to_conversion_pct": _safe_pct(conversions, curr["views"]),
            "overall_conversion_pct": _safe_pct(conversions, curr["impressions"]),
            "inspection_share_pct": _safe_pct(curr["inspections"], conversions),
            "offer_share_pct": _safe_pct(curr["offers"], conversions),
        },
        "series": [
            {
                "label": b["label"],
                "impressions": b["impressions"],
                "clicks": b["clicks"],
                "views": b["views"],
                "inspections": b["inspections"],
                "offers": b["offers"],
                "conversions": b["conversions"],
            }
            for b in buckets
        ],
        "top_properties": top_rows[:12],
    }


@router.get("/funnel/admin")
def get_admin_sales_funnel(
    range: str = Query(default="30d"),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    listing_type: Optional[str] = Query(default=None),
    _: User = Depends(require_permission("dashboard.admin")),
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    return _compute_funnel(
        session,
        scope="admin",
        scoped_property_ids=None,
        range_key=range,
        start_date=start_date,
        end_date=end_date,
        listing_type=listing_type or None,
        allow_custom=True,
    )


@router.get("/funnel/studio")
def get_studio_sales_funnel(
    range: str = Query(default="30d"),
    listing_type: Optional[str] = Query(default=None),
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    scoped_ids = session.exec(
        select(Property.id).where(
            or_(
                Property.created_by_id == user.id,
                (
                    (Property.landlord_id == user.id)
                    & Property.landlord_link_status.in_(["approved", "none"])
                ),
                (
                    (Property.agent_id == user.id)
                    & Property.agent_link_status.in_(["approved", "none"])
                ),
            )
        )
    ).all()
    return _compute_funnel(
        session,
        scope="studio",
        scoped_property_ids=list(scoped_ids),
        range_key=range,
        start_date=None,
        end_date=None,
        listing_type=listing_type or None,
        allow_custom=False,
    )
