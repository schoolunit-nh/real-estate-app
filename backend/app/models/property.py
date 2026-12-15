from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import Column, JSON
from sqlmodel import Field, SQLModel


class Property(SQLModel, table=True):
    id: str = Field(primary_key=True)
    slug: str = Field(index=True, unique=True)
    title: str
    summary: str = ""
    description: str = ""

    # Category & Type
    listing_type: str = Field(default="buy", index=True)  # buy | rent | shortlet | land | off_plan | commercial
    property_type: str = Field(default="duplex", index=True)

    # Nigerian NGN pricing & fee breakdown
    price_ngn: int = Field(default=0, index=True)
    rent_period: str = Field(default="one_time")  # one_time | yearly | monthly | nightly
    agency_fee_ngn: int = Field(default=0)
    agency_fee_mode: str = Field(default="percent")  # percent | fixed
    agency_fee_pct: Optional[float] = None
    legal_fee_ngn: int = Field(default=0)
    legal_fee_mode: str = Field(default="percent")  # percent | fixed
    legal_fee_pct: Optional[float] = None
    caution_fee_ngn: int = Field(default=0)
    caution_fee_mode: str = Field(default="fixed")  # percent | fixed
    caution_fee_pct: Optional[float] = None
    service_charge_ngn: int = Field(default=0)
    service_charge_mode: str = Field(default="fixed")  # percent | fixed
    service_charge_pct: Optional[float] = None
    inspection_fee_ngn: int = Field(default=0)
    inspection_mode: str = Field(default="optional")  # optional | required | disabled

    # Nigerian Location
    state: str = Field(index=True)
    city: str = Field(index=True)
    area: str = Field(default="", index=True)
    address: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    # Specifications & Media
    bedrooms: int = Field(default=0)
    bathrooms: int = Field(default=0)
    toilets: int = Field(default=0)
    parking_spaces: int = Field(default=0)
    floors: int = Field(default=1)
    area_sqm: int = Field(default=0)
    furnishing: str = Field(default="unfurnished")  # unfurnished | semi_furnished | furnished
    amenities: List[str] = Field(default_factory=list, sa_column=Column(JSON))
    images: List[str] = Field(default_factory=list, sa_column=Column(JSON))
    gallery: List[Dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))

    # Title Verification (separated from document type)
    title_document_type: str = Field(default="c_of_o")
    title_document_url: Optional[str] = None
    title_verified: bool = Field(default=False)
    # unverified | pending | verified | rejected
    title_verification_status: str = Field(default="unverified", index=True)
    title_verification_notes: Optional[str] = None

    # Listing Tier & Promotion (Free Rent / Free Basic Sale vs Paid Featured/Premium Sale)
    # free | basic_sale | featured_sale | premium_sale
    listing_tier: str = Field(default="free", index=True)
    # not_required | pending_payment | paid | failed
    tier_payment_status: str = Field(default="not_required", index=True)
    tier_amount_ngn: int = Field(default=0)
    tier_payment_reference: Optional[str] = None
    featured_until: Optional[datetime] = None

    # Ownership & Review Pipeline
    created_by_id: str = Field(foreign_key="user.id", index=True)
    landlord_id: Optional[str] = Field(default=None, foreign_key="user.id", index=True)
    agent_id: Optional[str] = Field(default=None, foreign_key="user.id", index=True)
    # none | pending_approval | approved | rejected
    landlord_link_status: str = Field(default="none", index=True)
    landlord_mandate_url: Optional[str] = None
    landlord_link_requested_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
    landlord_link_decided_at: Optional[datetime] = None
    # none | pending_approval | approved | rejected
    agent_link_status: str = Field(default="none", index=True)
    agent_link_requested_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
    agent_link_decided_at: Optional[datetime] = None

    # draft | pending_review | changes_requested | rejected | published | reserved | sold | rented | suspended
    status: str = Field(default="draft", index=True)
    review_notes: Optional[str] = None
    reviewed_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
    reviewed_at: Optional[datetime] = None
    submitted_at: Optional[datetime] = None
    published_at: Optional[datetime] = None
    has_pending_edit: bool = Field(default=False, index=True)
    pending_edit_json: Optional[Dict[str, Any]] = Field(default=None, sa_column=Column(JSON))
    draft_expires_at: Optional[datetime] = None

    is_featured: bool = Field(default=False)
    views_count: int = Field(default=0)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class PropertyReviewLog(SQLModel, table=True):
    id: str = Field(primary_key=True)
    property_id: str = Field(foreign_key="property.id", index=True)
    actor_id: str = Field(foreign_key="user.id")
    from_status: str
    to_status: str
    notes: str = ""
    created_at: datetime = Field(default_factory=datetime.utcnow)
