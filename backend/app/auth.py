from fastapi import APIRouter, Depends, Header, HTTPException
from sqlmodel import Session, select

from .database import get_session
from .models.user import User
from .rbac import (
    PERMISSIONS_CATALOG,
    ROLE_HOME_ROUTES,
    ROLE_PERMISSIONS,
    ROLES_META,
    get_current_user,
    get_home_route,
    get_role_permissions,
)
from .services.phone import normalize_phone
from .schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RbacConfigResponse,
    RbacPermissionMeta,
    RbacRoleMeta,
    RegisterRequest,
    UserPublic,
)
from .security import hash_password, issue_token, new_id, revoke_token, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


def to_user_public(user: User) -> UserPublic:
    return UserPublic(
        id=user.id,
        name=user.name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        agency_name=user.agency_name,
        is_verified_partner=user.is_verified_partner,
        avatar_url=user.avatar_url,
        bio=user.bio,
        is_active=user.is_active,
        is_suspended=user.is_suspended,
        notify_email=bool(getattr(user, "notify_email", True)),
        notify_push=bool(getattr(user, "notify_push", True)),
        notify_deals=bool(getattr(user, "notify_deals", True)),
        notify_inspections=bool(getattr(user, "notify_inspections", True)),
        notify_marketing=bool(getattr(user, "notify_marketing", False)),
        created_at=user.created_at,
        permissions=get_role_permissions(user.role),
        home_route=get_home_route(user.role),
    )


@router.get("/rbac", response_model=RbacConfigResponse)
def get_rbac_config():
    """Authoritative backend RBAC definition consumed dynamically by the frontend."""
    return RbacConfigResponse(
        roles=[RbacRoleMeta(**r) for r in ROLES_META],
        permissions_catalog=[RbacPermissionMeta(**p) for p in PERMISSIONS_CATALOG],
        role_permissions=ROLE_PERMISSIONS,
        role_home_routes=ROLE_HOME_ROUTES,
    )


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(payload: RegisterRequest, session: Session = Depends(get_session)):
    email = payload.email.strip().lower()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Valid email address is required")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    if not payload.name.strip():
        raise HTTPException(status_code=400, detail="Full name is required")

    try:
        phone = normalize_phone(payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if payload.role in {"landlord", "agent"} and not phone:
        raise HTTPException(status_code=400, detail="A phone number is required for landlords and agents")

    existing = session.exec(select(User).where(User.email == email)).first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    user = User(
        id=new_id(),
        name=payload.name.strip(),
        email=email,
        phone=phone,
        role=payload.role,
        password_hash=hash_password(payload.password),
        agency_name=payload.agency_name.strip() if payload.agency_name else None,
        is_verified_partner=False,
        is_active=True,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    token = issue_token(session, user.id)
    return AuthResponse(token=token, user=to_user_public(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, session: Session = Depends(get_session)):
    user = session.exec(select(User).where(User.email == payload.email.strip().lower())).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account has been deactivated by an administrator")
    if user.is_suspended:
        raise HTTPException(status_code=403, detail="Account has been suspended pending Ops resolution")
    token = issue_token(session, user.id)
    return AuthResponse(token=token, user=to_user_public(user))


@router.get("/me", response_model=UserPublic)
def me(current: User = Depends(get_current_user)):
    return to_user_public(current)


@router.patch("/me", response_model=UserPublic)
def update_my_profile(
    payload: ProfileUpdateRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if payload.name is not None:
        clean_name = payload.name.strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Full name cannot be empty")
        current.name = clean_name
    if payload.phone is not None:
        try:
            phone = normalize_phone(payload.phone)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if current.role in {"landlord", "agent"} and not phone:
            raise HTTPException(status_code=400, detail="A phone number is required for landlords and agents")
        current.phone = phone
    if payload.bio is not None:
        current.bio = payload.bio.strip()[:1000]
    if payload.agency_name is not None and current.role in {"agent", "landlord", "admin"}:
        current.agency_name = payload.agency_name.strip() or None
    if payload.avatar_url is not None:
        cleaned_avatar = payload.avatar_url.strip()
        if cleaned_avatar and not (cleaned_avatar.startswith("/uploads/") or cleaned_avatar.startswith("https://")):
            raise HTTPException(status_code=400, detail="Invalid avatar URL")
        current.avatar_url = cleaned_avatar or None
    session.add(current)
    session.commit()
    session.refresh(current)
    return to_user_public(current)


@router.post("/change-password", status_code=204)
def change_password(
    payload: ChangePasswordRequest,
    current: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if not verify_password(payload.current_password, current.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters")
    if payload.new_password == payload.current_password:
        raise HTTPException(status_code=400, detail="New password must be different from your current password")
    current.password_hash = hash_password(payload.new_password)
    session.add(current)
    session.commit()
    return None


@router.post("/logout", status_code=204)
def logout(
    authorization: str | None = Header(default=None),
    session: Session = Depends(get_session),
):
    if authorization and authorization.startswith("Bearer "):
        revoke_token(session, authorization.removeprefix("Bearer ").strip())
    return None
