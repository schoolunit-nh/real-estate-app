from datetime import datetime
from typing import Optional

from pydantic import field_serializer
from sqlmodel import Field, SQLModel

from ..security import format_utc_iso
from .auth import UserPublicProfile
from .deal import PropertyTiny


class InquiryCreate(SQLModel):
    property_id: str
    initial_message: str = Field(default="", max_length=4000)


class InquiryMessageCreate(SQLModel):
    content: str = Field(min_length=1, max_length=4000)


class InquiryMessageRead(SQLModel):
    id: str
    thread_id: str
    sender_id: str
    sender_name: str
    sender_role: str
    content: str
    sent_at: datetime

    @field_serializer("sent_at")
    def _ser_sent_at(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)


class InquiryThreadRead(SQLModel):
    id: str
    property_id: str
    customer_id: str
    agent_or_landlord_id: str
    subject: str
    updated_at: datetime
    property: Optional[PropertyTiny] = None
    customer: Optional[UserPublicProfile] = None
    partner: Optional[UserPublicProfile] = None
    last_message: Optional[str] = None
    unread_count: int = 0

    @field_serializer("updated_at")
    def _ser_updated_at(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)
