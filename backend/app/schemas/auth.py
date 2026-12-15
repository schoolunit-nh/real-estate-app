from datetime import datetime
from typing import Dict, List, Literal, Optional

from sqlmodel import SQLModel


class RegisterRequest(SQLModel):
    name: str
    email: str
    phone: str = ""
    password: str
    role: Literal["landlord", "agent", "customer"] = "customer"
    agency_name: Optional[str] = None


class LoginRequest(SQLModel):
    email: str
    password: str


class UserPublicProfile(SQLModel):
    id: str
    name: str
    role: str
    agency_name: Optional[str] = None
    is_verified_partner: bool
    avatar_url: Optional[str] = None


class UserSummary(UserPublicProfile):
    email: str
    phone: str


class UserPublic(UserSummary):
    bio: str
    is_active: bool
    is_suspended: bool = False
    notify_email: bool = True
    notify_push: bool = True
    notify_deals: bool = True
    notify_inspections: bool = True
    notify_marketing: bool = False
    created_at: datetime
    permissions: List[str]
    home_route: str


class ProfileUpdateRequest(SQLModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    bio: Optional[str] = None
    agency_name: Optional[str] = None
    avatar_url: Optional[str] = None


class ChangePasswordRequest(SQLModel):
    current_password: str
    new_password: str


class NotificationPreferencesUpdate(SQLModel):
    notify_email: Optional[bool] = None
    notify_push: Optional[bool] = None
    notify_deals: Optional[bool] = None
    notify_inspections: Optional[bool] = None
    notify_marketing: Optional[bool] = None


class NotificationPreferencesRead(SQLModel):
    notify_email: bool = True
    notify_push: bool = True
    notify_deals: bool = True
    notify_inspections: bool = True
    notify_marketing: bool = False


class UserAdminUpdate(SQLModel):
    role: Optional[Literal["admin", "landlord", "agent", "customer"]] = None
    is_verified_partner: Optional[bool] = None
    is_active: Optional[bool] = None
    is_suspended: Optional[bool] = None
    agency_name: Optional[str] = None


class AuthResponse(SQLModel):
    token: str
    user: UserPublic


class RbacRoleMeta(SQLModel):
    key: str
    label: str
    description: str


class RbacPermissionMeta(SQLModel):
    key: str
    label: str
    category: str


class RbacConfigResponse(SQLModel):
    roles: List[RbacRoleMeta]
    permissions_catalog: List[RbacPermissionMeta]
    role_permissions: Dict[str, List[str]]
    role_home_routes: Dict[str, str]


class UserPage(SQLModel):
    """One page of the admin account list plus the total matching count."""

    items: List[UserPublic]
    total: int
    limit: int
    offset: int
