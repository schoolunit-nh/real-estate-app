from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class AgentCancellationLog(SQLModel, table=True):
    """Ops-only cancellation/no-show log on an agent's record. Never exposed publicly."""

    id: str = Field(primary_key=True)
    agent_id: str = Field(foreign_key="user.id", index=True)
    inspection_id: str = Field(foreign_key="inspection.id", unique=True, index=True)
    reason: str = ""
    notice_minutes: int = Field(default=0)
    is_no_show: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class OpsSettings(SQLModel, table=True):
    """Singleton adjustable thresholds for automated ops review flagging."""

    id: str = Field(default="default", primary_key=True)
    cancellation_threshold_count: int = Field(default=3)
    cancellation_window_days: int = Field(default=30)
    low_rating_threshold: float = Field(default=3.2)
    low_rating_min_reviews: int = Field(default=3)
    booking_response_window_hours: int = Field(default=24)
    booking_payment_window_hours: int = Field(default=24)
    booking_platform_fee_ngn: int = Field(default=0)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class OpsReviewCase(SQLModel, table=True):
    id: str = Field(primary_key=True)
    agent_id: str = Field(foreign_key="user.id", index=True)
    # cancellation_pattern | low_rating_trend | review_dispute
    trigger_type: str = Field(index=True)
    # open | resolved
    status: str = Field(default="open", index=True)
    summary: str = ""
    related_entity_id: Optional[str] = Field(default=None, index=True)
    # warning | lower_ranking | suspend | keep_review | remove_review | dismissed
    outcome: Optional[str] = None
    resolution_notes: str = ""
    reviewed_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    resolved_at: Optional[datetime] = None
