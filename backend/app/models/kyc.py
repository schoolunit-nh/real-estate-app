from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class AdvertiserKycSubmission(SQLModel, table=True):
    """Advertiser identity verification record, strictly separate from property title documents."""

    id: str = Field(primary_key=True)
    user_id: str = Field(foreign_key="user.id", index=True)
    id_type: str  # nin | bvn | passport | drivers_license | cac
    id_number_masked: str
    id_document_url: str
    selfie_url: Optional[str] = None
    business_name: Optional[str] = None

    # mono | manual_fallback
    verification_source: str = Field(default="manual_fallback", index=True)
    # verified | pending_manual_review | rejected
    status: str = Field(default="pending_manual_review", index=True)
    nin_verified_by_provider: bool = Field(default=False)
    provider_reference: Optional[str] = None
    provider_error: Optional[str] = None

    reviewer_id: Optional[str] = Field(default=None, foreign_key="user.id")
    review_notes: Optional[str] = None
    submitted_at: datetime = Field(default_factory=datetime.utcnow)
    reviewed_at: Optional[datetime] = None

