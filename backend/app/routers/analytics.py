from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, List
from urllib.parse import urlparse

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlmodel import Session, or_, select

from ..config import get_settings
from ..database import get_session
from ..models.deal import Inspection, Offer, Transaction
from ..models.kyc import AdvertiserKycSubmission
from ..models.ops import OpsReviewCase
from ..models.property import Property
from ..models.user import User
from ..rbac import require_permission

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
        "ops_open_count": int(ops_open or 0),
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
            1 for i in inspections if i.status in {"requested", "confirmed"}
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
    resend_ready = bool((settings.resend_api_key or "").strip())
    fcm_ready = bool((settings.firebase_credentials_json or "").strip())

    geo_provider = (settings.geocode_provider or "photon").strip().lower()
    if geo_provider == "google":
        geo_ready = bool((settings.google_maps_api_key or "").strip())
        geo_status = "connected" if geo_ready else "fallback"
        geo_label = "Google Geocoding API"
    elif geo_provider == "mapbox":
        geo_ready = bool((settings.mapbox_token or "").strip())
        geo_status = "connected" if geo_ready else "fallback"
        geo_label = "Mapbox Geocoding API"
    elif geo_provider == "none":
        geo_ready = False
        geo_status = "unconfigured"
        geo_label = "Disabled (Local Catalog Only)"
    else:
        geo_ready = True
        geo_status = "connected"
        geo_label = "Photon (OpenStreetMap Free)"

    cdn_configured = bool((settings.cdn_base_url or "").strip())

    services: List[Dict[str, Any]] = [
        {
            "key": "geocoding",
            "name": "Geocoding & Places Autocomplete",
            "category": "Map & Location",
            "provider": geo_label,
            "status": geo_status,
            "summary": (
                "Powers Nigerian street, estate & landmark lookup cached in GeocodeCache."
                if geo_status == "connected"
                else "Configured provider key missing; falling back to local Nigerian area catalog."
            ),
            "details": [
                {"label": "Configured Provider", "value": geo_provider.upper()},
                {"label": "API Key Present", "value": "Yes" if geo_ready else "No / Not required"},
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
            "provider": "Resend" if resend_ready else "Simulated Log Only",
            "status": "connected" if resend_ready else "fallback",
            "summary": (
                "Sending live emails for alerts, viewing notices, and ops updates."
                if resend_ready
                else "API key not set — emails are simulated and recorded in NotificationDeliveryLog."
            ),
            "details": [
                {"label": "Sender Address", "value": settings.resend_from_email},
                {"label": "API Key", "value": "Configured" if resend_ready else "Missing"},
            ],
            "env_vars": ["REALESTATE_RESEND_API_KEY", "REALESTATE_RESEND_FROM_EMAIL"],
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
