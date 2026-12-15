from typing import List, Optional, Union

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlmodel import Session, or_, select

from ..auth import to_user_public
from ..database import get_session
from ..models.user import User
from ..rbac import get_current_user, require_permission
from ..schemas.auth import UserAdminUpdate, UserPage, UserPublic, UserPublicProfile, UserSummary
from ..security import revoke_user_sessions
from ..services.hydrators import to_user_public_profile, to_user_summary

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/directory", response_model=List[Union[UserSummary, UserPublicProfile]])
def list_user_directory(
    role: Optional[str] = None,
    q: Optional[str] = Query(default=None, max_length=120),
    current_user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Lightweight directory for searchable Agent / Landlord / Customer comboboxes.

    Anti-fraud guard: non-admin partners looking up landlords must supply a search
    query ``q`` (at least 2 chars) instead of enumerating all landlords on the platform.
    """
    if current_user.role not in {"admin", "agent", "landlord"}:
        raise HTTPException(
            status_code=403,
            detail="Directory access is restricted to verified partners and admins",
        )
    term = (q or "").strip().lower()
    if current_user.role != "admin" and role in {"landlord", "agent"} and len(term) < 2:
        return []
    stmt = select(User).where(User.is_active == True, User.is_suspended == False)  # noqa: E712
    if role:
        if current_user.role != "admin" and role not in {"agent", "landlord"}:
            raise HTTPException(status_code=403, detail="Not authorized to list this role")
        stmt = stmt.where(User.role == role)
    elif current_user.role != "admin":
        stmt = stmt.where(User.role.in_(["agent", "landlord"]))
    if term:
        like = f"%{term}%"
        stmt = stmt.where(
            or_(
                func.lower(User.email) == term,
                func.lower(User.name).like(like),
                func.lower(func.coalesce(User.agency_name, "")).like(like),
            )
        )
    stmt = stmt.order_by(User.name.asc())
    if current_user.role != "admin":
        stmt = stmt.limit(15)
    users = session.exec(stmt).all()
    if current_user.role == "admin":
        return [to_user_summary(u) for u in users]
    return [to_user_public_profile(u) for u in users]


USER_STATUS_FILTERS = {"active", "inactive", "suspended", "verified", "unverified"}


@router.get("/paged", response_model=UserPage)
def list_users_paged(
    q: Optional[str] = Query(default=None, max_length=120),
    role: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_permission("users.manage")),
    session: Session = Depends(get_session),
):
    """Paginated, searchable account list for the admin Users & Roles page (newest first)."""
    conditions = []
    if role:
        conditions.append(User.role == role)
    if status:
        if status not in USER_STATUS_FILTERS:
            raise HTTPException(status_code=400, detail="Unknown status filter")
        conditions.append(
            {
                "active": (User.is_active == True) & (User.is_suspended == False),  # noqa: E712
                "inactive": User.is_active == False,  # noqa: E712
                "suspended": User.is_suspended == True,  # noqa: E712
                "verified": User.is_verified_partner == True,  # noqa: E712
                "unverified": User.is_verified_partner == False,  # noqa: E712
            }[status]
        )
    term = (q or "").strip().lower()
    if term:
        like = f"%{term}%"
        conditions.append(
            or_(
                func.lower(User.name).like(like),
                func.lower(User.email).like(like),
                func.lower(User.phone).like(like),
                func.lower(func.coalesce(User.agency_name, "")).like(like),
            )
        )

    total = session.exec(select(func.count(User.id)).where(*conditions)).one()
    rows = session.exec(
        select(User)
        .where(*conditions)
        .order_by(User.created_at.desc(), User.id.asc())
        .offset(offset)
        .limit(limit)
    ).all()
    return UserPage(
        items=[to_user_public(u) for u in rows],
        total=int(total or 0),
        limit=limit,
        offset=offset,
    )


@router.get("", response_model=List[UserPublic])
def list_all_users_admin(
    role: Optional[str] = None,
    _: User = Depends(require_permission("users.manage")),
    session: Session = Depends(get_session),
):
    stmt = select(User)
    if role:
        stmt = stmt.where(User.role == role)
    stmt = stmt.order_by(User.created_at.desc())
    return [to_user_public(u) for u in session.exec(stmt).all()]


@router.patch("/{user_id}", response_model=UserPublic)
def update_user_admin(
    user_id: str,
    payload: UserAdminUpdate,
    admin: User = Depends(require_permission("users.manage")),
    session: Session = Depends(get_session),
):
    target = session.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == admin.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own admin account")
    if target.id == admin.id and payload.role is not None and payload.role != "admin":
        raise HTTPException(status_code=400, detail="You cannot change your own admin role")

    removing_admin = target.role == "admin" and (
        payload.is_active is False
        or payload.is_suspended is True
        or (payload.role is not None and payload.role != "admin")
    )
    if removing_admin:
        other_active_admins = session.exec(
            select(User).where(
                User.role == "admin",
                User.is_active == True,  # noqa: E712
                User.is_suspended == False,  # noqa: E712
                User.id != target.id,
            )
        ).all()
        if not other_active_admins:
            raise HTTPException(status_code=400, detail="Cannot deactivate or demote the last active admin")

    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(target, field, val)
    if payload.is_active is False or payload.is_suspended is True:
        revoke_user_sessions(session, target.id)
    session.add(target)
    session.commit()
    session.refresh(target)
    return to_user_public(target)
