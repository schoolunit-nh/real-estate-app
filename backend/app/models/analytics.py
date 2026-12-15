from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class PropertyFunnelEvent(SQLModel, table=True):
    """Tracks listing funnel interactions: impression -> click -> view."""

    id: str = Field(primary_key=True)
    property_id: str = Field(foreign_key="property.id", index=True)
    # impression | click | view
    event_type: str = Field(index=True)
    # home | search | recommended | similar | detail | feed
    source: str = Field(default="feed")
    viewer_id: Optional[str] = Field(default=None, foreign_key="user.id", index=True)
    session_key: Optional[str] = Field(default=None, index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow, index=True)
