from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from sqlmodel import Field, SQLModel

from .auth import UserPublicProfile


class PropertyPhoto(SQLModel):
    url: str
    thumbnail_url: Optional[str] = None
    section: str = "Other"
    caption: str = ""


class PropertyCreate(SQLModel):
    title: str
    summary: str = ""
    description: str = ""
    listing_type: Literal["buy", "rent", "shortlet", "land", "off_plan", "commercial"] = "buy"
    property_type: str = "duplex"
    price_ngn: int
    rent_period: Literal["one_time", "yearly", "monthly", "nightly"] = "one_time"
    agency_fee_ngn: int = 0
    agency_fee_mode: Literal["percent", "fixed"] = "percent"
    agency_fee_pct: Optional[float] = Field(default=None, ge=0, le=100)
    legal_fee_ngn: int = 0
    legal_fee_mode: Literal["percent", "fixed"] = "percent"
    legal_fee_pct: Optional[float] = Field(default=None, ge=0, le=100)
    caution_fee_ngn: int = 0
    caution_fee_mode: Literal["percent", "fixed"] = "fixed"
    caution_fee_pct: Optional[float] = Field(default=None, ge=0, le=100)
    service_charge_ngn: int = 0
    service_charge_mode: Literal["percent", "fixed"] = "fixed"
    service_charge_pct: Optional[float] = Field(default=None, ge=0, le=100)
    inspection_fee_ngn: int = Field(default=0, ge=0)
    inspection_mode: Literal["optional", "required", "disabled"] = "optional"
    state: str
    city: str = ""
    area: str = ""
    address: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    bedrooms: int = 0
    bathrooms: int = 0
    toilets: int = 0
    parking_spaces: int = 0
    floors: int = 1
    area_sqm: int = 0
    furnishing: Literal["unfurnished", "semi_furnished", "furnished"] = "unfurnished"
    amenities: List[str] = []
    images: List[str] = []
    gallery: Optional[List[PropertyPhoto]] = None
    title_document_type: str = "c_of_o"
    title_document_url: Optional[str] = None
    listing_tier: Optional[Literal["free", "basic_sale", "featured_sale", "premium_sale"]] = None
    landlord_id: Optional[str] = None
    landlord_mandate_url: Optional[str] = None
    agent_id: Optional[str] = None
    submit_for_review: bool = False


class PropertyUpdate(SQLModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    description: Optional[str] = None
    listing_type: Optional[Literal["buy", "rent", "shortlet", "land", "off_plan", "commercial"]] = None
    property_type: Optional[str] = None
    price_ngn: Optional[int] = Field(default=None, ge=0)
    rent_period: Optional[Literal["one_time", "yearly", "monthly", "nightly"]] = None
    agency_fee_ngn: Optional[int] = Field(default=None, ge=0)
    agency_fee_mode: Optional[Literal["percent", "fixed"]] = None
    agency_fee_pct: Optional[float] = Field(default=None, ge=0, le=100)
    legal_fee_ngn: Optional[int] = Field(default=None, ge=0)
    legal_fee_mode: Optional[Literal["percent", "fixed"]] = None
    legal_fee_pct: Optional[float] = Field(default=None, ge=0, le=100)
    caution_fee_ngn: Optional[int] = Field(default=None, ge=0)
    caution_fee_mode: Optional[Literal["percent", "fixed"]] = None
    caution_fee_pct: Optional[float] = Field(default=None, ge=0, le=100)
    service_charge_ngn: Optional[int] = Field(default=None, ge=0)
    service_charge_mode: Optional[Literal["percent", "fixed"]] = None
    service_charge_pct: Optional[float] = Field(default=None, ge=0, le=100)
    inspection_fee_ngn: Optional[int] = Field(default=None, ge=0)
    inspection_mode: Optional[Literal["optional", "required", "disabled"]] = None
    state: Optional[str] = None
    city: Optional[str] = None
    area: Optional[str] = None
    address: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    bedrooms: Optional[int] = Field(default=None, ge=0)
    bathrooms: Optional[int] = Field(default=None, ge=0)
    toilets: Optional[int] = Field(default=None, ge=0)
    parking_spaces: Optional[int] = Field(default=None, ge=0)
    floors: Optional[int] = Field(default=None, ge=0)
    area_sqm: Optional[int] = Field(default=None, ge=0)
    furnishing: Optional[Literal["unfurnished", "semi_furnished", "furnished"]] = None
    amenities: Optional[List[str]] = None
    images: Optional[List[str]] = None
    gallery: Optional[List[PropertyPhoto]] = None
    title_document_type: Optional[str] = None
    title_document_url: Optional[str] = None
    listing_tier: Optional[Literal["free", "basic_sale", "featured_sale", "premium_sale"]] = None
    landlord_id: Optional[str] = None
    landlord_mandate_url: Optional[str] = None
    agent_id: Optional[str] = None
    is_featured: Optional[bool] = None


class PropertyReviewRequest(SQLModel):
    decision: Literal["approve", "request_changes", "reject"]
    notes: str = ""
    title_verified: Optional[bool] = None
    title_verification_status: Optional[Literal["unverified", "pending", "verified", "rejected"]] = None
    title_verification_notes: Optional[str] = None


class LandlordLinkDecisionRequest(SQLModel):
    decision: Literal["approve", "reject"]
    notes: str = ""


class AgentLinkDecisionRequest(SQLModel):
    decision: Literal["approve", "reject"]
    notes: str = ""


class PropertySuspendRequest(SQLModel):
    reason: str


class PropertyRestoreRequest(SQLModel):
    target_status: Literal["published", "pending_review"] = "published"
    notes: str = ""


class PropertyReviewLogRead(SQLModel):
    id: str
    property_id: str
    actor_id: str
    actor_name: str
    actor_role: str
    from_status: str
    to_status: str
    notes: str
    created_at: datetime


class PropertyRead(SQLModel):
    id: str
    slug: str
    title: str
    summary: str
    description: str
    listing_type: str
    property_type: str
    price_ngn: int
    rent_period: str
    agency_fee_ngn: int
    agency_fee_mode: str = "fixed"
    agency_fee_pct: Optional[float] = None
    legal_fee_ngn: int
    legal_fee_mode: str = "fixed"
    legal_fee_pct: Optional[float] = None
    caution_fee_ngn: int
    caution_fee_mode: str = "fixed"
    caution_fee_pct: Optional[float] = None
    service_charge_ngn: int
    service_charge_mode: str = "fixed"
    service_charge_pct: Optional[float] = None
    inspection_fee_ngn: int = 0
    inspection_mode: str = "optional"
    total_initial_ngn: int
    state: str
    city: str
    area: str
    address: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    bedrooms: int
    bathrooms: int
    toilets: int
    parking_spaces: int
    floors: int
    area_sqm: int
    furnishing: str
    amenities: List[str]
    images: List[str]
    gallery: List[PropertyPhoto] = []
    cover_thumbnail: Optional[str] = None
    title_document_type: str
    title_document_url: Optional[str] = None
    title_verified: bool
    title_verification_status: str = "unverified"
    title_verification_notes: Optional[str] = None
    listing_tier: str = "free"
    tier_payment_status: str = "not_required"
    tier_amount_ngn: int = 0
    tier_payment_reference: Optional[str] = None
    featured_until: Optional[datetime] = None
    created_by_id: str
    landlord_id: Optional[str] = None
    agent_id: Optional[str] = None
    landlord_link_status: str = "none"
    landlord_mandate_url: Optional[str] = None
    landlord_link_requested_by_id: Optional[str] = None
    landlord_link_decided_at: Optional[datetime] = None
    agent_link_status: str = "none"
    agent_link_requested_by_id: Optional[str] = None
    agent_link_decided_at: Optional[datetime] = None
    status: str
    review_notes: Optional[str] = None
    reviewed_by_id: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    submitted_at: Optional[datetime] = None
    published_at: Optional[datetime] = None
    has_pending_edit: bool = False
    pending_edit_json: Optional[Dict[str, Any]] = None
    draft_expires_at: Optional[datetime] = None
    is_featured: bool
    views_count: int
    created_at: datetime
    updated_at: datetime
    creator: Optional[UserPublicProfile] = None
    landlord: Optional[UserPublicProfile] = None
    agent: Optional[UserPublicProfile] = None
    is_saved: bool = False


class PropertyDetailRead(PropertyRead):
    review_logs: List[PropertyReviewLogRead] = []


class AreaSuggestion(SQLModel):
    area: str
    city: str
    state: str
    score: float = 0.0


class HigherPriceOption(SQLModel):
    property: PropertyRead
    price_gap_ngn: int
    price_gap_pct: float


class NearbyAreaOption(SQLModel):
    property: PropertyRead
    from_area: str
    distance_km: float
    travel_time_mins: int


class RelaxedFilterOption(SQLModel):
    relaxed_field: str
    relaxed_label: str
    items: List[PropertyRead] = []


class TypicalPriceRange(SQLModel):
    area: str
    listing_type: Optional[str] = None
    min_price_ngn: int
    median_price_ngn: int
    max_price_ngn: int
    sample_count: int


class ClosestOptionsBundle(SQLModel):
    higher_price: List[HigherPriceOption] = []
    nearby_areas: List[NearbyAreaOption] = []
    relaxed_filter: Optional[RelaxedFilterOption] = None
    typical_prices: Optional[TypicalPriceRange] = None


class PropertySearchResponse(SQLModel):
    items: List[PropertyRead] = []
    total: int = 0
    page: int = 1
    page_size: int = 16
    has_more: bool = False
    price_swapped: bool = False
    effective_min_price: Optional[int] = None
    effective_max_price: Optional[int] = None
    area_not_found: bool = False
    area_suggestions: List[AreaSuggestion] = []
    geo_radius_km: Optional[float] = None
    geo_label: Optional[str] = None
    closest_options: Optional[ClosestOptionsBundle] = None


class SavedPropertyRead(SQLModel):
    id: str
    property_id: str
    created_at: datetime
    property: PropertyRead


class SearchAlertCreate(SQLModel):
    label: str = ""
    filters: Dict[str, Any] = {}


class SearchAlertRead(SQLModel):
    id: str
    user_id: str
    label: str
    filters: Dict[str, Any] = {}
    is_active: bool
    last_matched_at: Optional[datetime] = None
    created_at: datetime


class InferredLocation(SQLModel):
    area: Optional[str] = None
    state: Optional[str] = None
    source: str
    reason_label: str


class ActiveMarketRead(SQLModel):
    state: str
    listing_count: int
    areas: List[str] = []


class RecommendationsResponse(SQLModel):
    inferred_location: InferredLocation
    recommended: List[PropertyRead] = []
    active_markets: List[ActiveMarketRead] = []
