from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class User(SQLModel, table=True):
    id: str = Field(primary_key=True)
    name: str
    email: str = Field(index=True, unique=True)
    phone: str = ""
    role: str = Field(default="customer", index=True)  # admin | landlord | agent | customer
    password_hash: str = ""
    agency_name: Optional[str] = None
    bio: str = ""
    avatar_url: Optional[str] = None
    is_verified_partner: bool = Field(default=False)
    is_active: bool = Field(default=True)
    warning_count: int = Field(default=0)
    ranking_penalty: int = Field(default=0)
    is_suspended: bool = Field(default=False)
    notify_email: bool = Field(default=True)
    notify_push: bool = Field(default=True)
    notify_deals: bool = Field(default=True)
    notify_inspections: bool = Field(default=True)
    notify_marketing: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class UserSession(SQLModel, table=True):
    token: str = Field(primary_key=True)
    user_id: str = Field(foreign_key="user.id", index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    expires_at: datetime
