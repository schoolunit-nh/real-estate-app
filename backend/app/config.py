from functools import lru_cache
from pathlib import Path
from typing import List, Optional

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Central app configuration loaded from environment variables / .env."""

    database_url: str = "sqlite:///./realestate.db"
    echo_sql: bool = False
    # Connection pooling: auto | null | queue. "auto" uses no app-side pool on serverless
    # (Vercel / AWS Lambda), where every warm instance would otherwise hold its own pool open
    # and exhaust Supabase's pooler, and a small QueuePool everywhere else.
    db_pool_mode: str = "auto"
    db_pool_size: int = 3
    db_max_overflow: int = 2
    # Create missing tables + seed reference data on startup. Turn off once Alembic owns the schema.
    run_startup_db_tasks: bool = True
    uploads_dir: str = str(Path(__file__).resolve().parent.parent / "uploads")
    cdn_base_url: Optional[str] = None

    cors_origins: List[str] = ["*"]
    cors_allow_credentials: bool = False

    app_name: str = "JajaRent Real Estate API"
    app_version: str = "2.0.0"
    seed_demo_data: bool = False

    # Transactional Email provider: auto | smtp | resend | none
    # "auto" prefers SMTP when REALESTATE_SMTP_HOST is set, else Resend when REALESTATE_RESEND_API_KEY is set.
    email_provider: str = "auto"
    email_from: Optional[str] = None

    # cPanel / standard SMTP settings
    smtp_host: Optional[str] = None
    smtp_port: int = 465
    smtp_username: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_use_ssl: bool = True
    smtp_use_tls: bool = False
    smtp_timeout_seconds: int = 10

    # Optional Resend Email API (no SMS)
    resend_api_key: Optional[str] = None
    resend_from_email: str = "notifications@jajarent.com"

    # Optional Firebase Cloud Messaging (FCM) service account JSON string or file path
    firebase_credentials_json: Optional[str] = None

    # Geocoding / Places provider: photon (default, free OSM) | google | mapbox | none
    geocode_provider: str = "photon"
    google_maps_api_key: Optional[str] = None
    mapbox_token: Optional[str] = None

    # Paystack (required for paid featured / premium sale listing promotions)
    paystack_secret_key: Optional[str] = None
    paystack_public_key: Optional[str] = None
    paystack_callback_url: Optional[str] = None

    # Mono Identity Verification (abstracted KYC; falls back to manual admin review on failure)
    mono_secret_key: Optional[str] = None
    mono_base_url: str = "https://api.withmono.com"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="REALESTATE_",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()
