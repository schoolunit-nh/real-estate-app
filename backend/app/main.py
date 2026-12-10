from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session

from . import auth
from .config import get_settings
from .database import create_db_and_tables, engine
from .routers import (
    alerts_and_saved,
    amenities,
    analytics,
    inquiries,
    inspections,
    kyc,
    locations,
    notifications,
    offers,
    ops,
    payments,
    properties,
    reviews,
    transactions,
    uploads,
    users,
)
from .seed import seed_data
from .services.amenity_catalog import seed_amenities_if_needed
from .services.nigeria_dataset import seed_locations_if_needed

settings = get_settings()


class CachedStaticFiles(StaticFiles):
    """StaticFiles with long-lived immutable cache headers for CDN-ready media delivery."""

    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            response.headers["Vary"] = "Accept-Encoding"
        return response


@asynccontextmanager
async def lifespan(app: FastAPI):
    Path(settings.uploads_dir).mkdir(parents=True, exist_ok=True)
    if settings.run_startup_db_tasks:
        # One short-lived connection: create missing tables, then idempotent reference-data seeds.
        create_db_and_tables()
        with Session(engine) as session:
            seed_locations_if_needed(session)
            seed_amenities_if_needed(session)
            if settings.seed_demo_data:
                seed_data(session)
    yield


app = FastAPI(
    title=settings.app_name,
    description="Nigerian Real Estate Marketplace, Property Review Pipeline & Admin Buyer Ledger.",
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=settings.cors_allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)

Path(settings.uploads_dir).mkdir(parents=True, exist_ok=True)
app.mount("/uploads", CachedStaticFiles(directory=settings.uploads_dir), name="uploads")

app.include_router(auth.router)
app.include_router(amenities.router)
app.include_router(locations.router)
app.include_router(properties.router)
app.include_router(alerts_and_saved.router)
app.include_router(notifications.router)
app.include_router(offers.router)
app.include_router(transactions.router)
app.include_router(inspections.router)
app.include_router(ops.router)
app.include_router(reviews.router)
app.include_router(inquiries.router)
app.include_router(users.router)
app.include_router(analytics.router)
app.include_router(uploads.router)
app.include_router(payments.router)
app.include_router(kyc.router)


@app.get("/api/health", tags=["health"])
def health():
    return {"status": "ok", "app": settings.app_name, "version": settings.app_version}
