from typing import Dict, List, Literal, Optional

from fastapi import Depends, Header, HTTPException
from sqlmodel import Session

from .database import get_session
from .models.user import User
from .security import resolve_token

RoleLiteral = Literal["admin", "landlord", "agent", "customer"]

ROLES_META: List[Dict[str, str]] = [
    {
        "key": "admin",
        "label": "Admin",
        "description": "Full platform governance, listing review & approval, RBAC oversight, and Buyer Ledger finalization.",
    },
    {
        "key": "landlord",
        "label": "Landlord",
        "description": "Property owner who creates listing drafts, links agents, manages inspections, and tracks deals.",
    },
    {
        "key": "agent",
        "label": "Agent",
        "description": "Real estate broker who uploads drafts, links landlords, coordinates viewings, and submits payment proofs.",
    },
    {
        "key": "customer",
        "label": "Customer",
        "description": "Buyer or tenant browsing verified listings, booking inspections, submitting offers, and messaging partners.",
    },
]

PERMISSIONS_CATALOG: List[Dict[str, str]] = [
    {"key": "marketplace.browse", "label": "Browse Published Marketplace", "category": "Marketplace"},
    {"key": "dashboard.admin", "label": "Access Admin Console", "category": "Dashboards"},
    {"key": "dashboard.uploader", "label": "Access Uploader Studio", "category": "Dashboards"},
    {"key": "dashboard.customer", "label": "Access Customer Portal", "category": "Dashboards"},
    {"key": "properties.create_draft", "label": "Create Property Drafts", "category": "Properties"},
    {"key": "properties.edit_own", "label": "Edit Own / Linked Properties", "category": "Properties"},
    {"key": "properties.submit_review", "label": "Submit Drafts for Admin Review", "category": "Properties"},
    {"key": "properties.delete_own_draft", "label": "Delete Own Drafts", "category": "Properties"},
    {"key": "properties.review", "label": "Review & Request Changes on Listings", "category": "Moderation"},
    {"key": "properties.publish", "label": "Approve & Publish Listings + Verify Title", "category": "Moderation"},
    {"key": "properties.manage_all", "label": "Manage All Properties", "category": "Moderation"},
    {"key": "offers.create", "label": "Submit Offers & Reservations", "category": "Deals"},
    {"key": "offers.manage_own", "label": "Accept or Decline Property Offers", "category": "Deals"},
    {"key": "offers.mark_payment_pending", "label": "Flag Offline Payment Pending Admin Verification", "category": "Deals"},
    {"key": "transactions.finalize", "label": "Finalize Sales & Rentals into Buyer Ledger", "category": "Ledger"},
    {"key": "transactions.create_offline", "label": "Record Direct Offline Sales & Rentals", "category": "Ledger"},
    {"key": "transactions.view_all", "label": "View Full Admin Buyer & Tenant Ledger", "category": "Ledger"},
    {"key": "transactions.view_own", "label": "View Own Closed Transactions", "category": "Ledger"},
    {"key": "inspections.book", "label": "Book Property Inspections", "category": "Inspections"},
    {"key": "inspections.manage", "label": "Confirm & Manage Inspections", "category": "Inspections"},
    {"key": "chat.access", "label": "Access Property Inquiry Chat", "category": "Messaging"},
    {"key": "users.manage", "label": "Manage Users & Roles", "category": "Governance"},
    {"key": "rbac.view", "label": "Inspect RBAC Matrix", "category": "Governance"},
    {"key": "ops.review", "label": "Ops Review Queue & Moderation", "category": "Governance"},
    {"key": "amenities.manage", "label": "Manage Amenities Catalog", "category": "Governance"},
]

ROLE_PERMISSIONS: Dict[str, List[str]] = {
    "admin": [
        "marketplace.browse",
        "dashboard.admin",
        "dashboard.uploader",
        "dashboard.customer",
        "properties.create_draft",
        "properties.edit_own",
        "properties.submit_review",
        "properties.delete_own_draft",
        "properties.review",
        "properties.publish",
        "properties.manage_all",
        "offers.create",
        "offers.manage_own",
        "offers.mark_payment_pending",
        "transactions.finalize",
        "transactions.create_offline",
        "transactions.view_all",
        "transactions.view_own",
        "inspections.book",
        "inspections.manage",
        "chat.access",
        "users.manage",
        "rbac.view",
        "ops.review",
        "amenities.manage",
    ],
    "landlord": [
        "marketplace.browse",
        "dashboard.uploader",
        "properties.create_draft",
        "properties.edit_own",
        "properties.submit_review",
        "properties.delete_own_draft",
        "offers.manage_own",
        "offers.mark_payment_pending",
        "transactions.view_own",
        "inspections.manage",
        "chat.access",
    ],
    "agent": [
        "marketplace.browse",
        "dashboard.uploader",
        "properties.create_draft",
        "properties.edit_own",
        "properties.submit_review",
        "properties.delete_own_draft",
        "offers.manage_own",
        "offers.mark_payment_pending",
        "transactions.view_own",
        "inspections.manage",
        "chat.access",
    ],
    "customer": [
        "marketplace.browse",
        "dashboard.customer",
        "offers.create",
        "transactions.view_own",
        "inspections.book",
        "chat.access",
    ],
}

ROLE_HOME_ROUTES: Dict[str, str] = {
    "admin": "/admin",
    "landlord": "/studio",
    "agent": "/studio",
    "customer": "/account",
}


def get_role_permissions(role: str) -> List[str]:
    return ROLE_PERMISSIONS.get(role, [])


def has_permission(role: str, permission: str) -> bool:
    return permission in get_role_permissions(role)


def get_home_route(role: str) -> str:
    return ROLE_HOME_ROUTES.get(role, "/")


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or malformed Authorization header")
    token = authorization.removeprefix("Bearer ").strip()
    user_id = resolve_token(session, token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Session expired or invalid")
    user = session.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Account inactive or no longer exists")
    if user.is_suspended:
        raise HTTPException(status_code=403, detail="Account has been suspended pending Ops resolution")
    return user


def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
) -> Optional[User]:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization.removeprefix("Bearer ").strip()
    user_id = resolve_token(session, token)
    if not user_id:
        return None
    user = session.get(User, user_id)
    if not user or not user.is_active or user.is_suspended:
        return None
    return user


def require_permission(*required: str):
    """FastAPI dependency enforcing that the authenticated user holds all listed permissions."""

    def dependency(user: User = Depends(get_current_user)) -> User:
        user_perms = set(get_role_permissions(user.role))
        missing = [perm for perm in required if perm not in user_perms]
        if missing:
            raise HTTPException(
                status_code=403,
                detail=f"Missing required permission(s): {', '.join(missing)}",
            )
        return user

    return dependency
