from datetime import datetime
import re
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel, select

from ..database import get_session
from ..models.amenity import Amenity
from ..models.property import Property
from ..models.user import User
from ..rbac import require_permission
from ..security import new_id

router = APIRouter(prefix="/api/amenities", tags=["amenities"])


class AmenityRead(SQLModel):
    id: str
    name: str
    icon: str
    category: str
    is_active: bool
    display_order: int
    created_at: datetime
    updated_at: datetime


class AmenityAdminRead(AmenityRead):
    usage_count: int = 0


class AmenityCreate(SQLModel):
    name: str
    icon: str = "check-circle-2"
    category: str = "General"
    is_active: bool = True
    display_order: Optional[int] = None


class AmenityUpdate(SQLModel):
    name: Optional[str] = None
    icon: Optional[str] = None
    category: Optional[str] = None
    is_active: Optional[bool] = None
    display_order: Optional[int] = None


def _normalize_name(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", (raw or "").strip())
    if len(cleaned) < 2 or len(cleaned) > 80:
        raise HTTPException(
            status_code=422,
            detail="Amenity name must be between 2 and 80 characters.",
        )
    return cleaned


def _count_amenity_usage(session: Session) -> Dict[str, int]:
    counts: Dict[str, int] = {}
    rows = session.exec(select(Property.amenities)).all()
    for amenity_list in rows:
        if not amenity_list:
            continue
        for item in amenity_list:
            if isinstance(item, str) and item:
                counts[item] = counts.get(item, 0) + 1
    return counts


def _to_admin_read(amenity: Amenity, usage_count: int) -> AmenityAdminRead:
    return AmenityAdminRead(
        id=amenity.id,
        name=amenity.name,
        icon=amenity.icon,
        category=amenity.category,
        is_active=amenity.is_active,
        display_order=amenity.display_order,
        created_at=amenity.created_at,
        updated_at=amenity.updated_at,
        usage_count=usage_count,
    )


@router.get("", response_model=List[AmenityRead])
def list_amenities(session: Session = Depends(get_session)):
    items = session.exec(
        select(Amenity)
        .where(Amenity.is_active == True)  # noqa: E712
        .order_by(Amenity.display_order.asc(), Amenity.name.asc())
    ).all()
    return [AmenityRead.model_validate(item) for item in items]


@router.get("/admin", response_model=List[AmenityAdminRead])
def list_amenities_admin(
    _: User = Depends(require_permission("amenities.manage")),
    session: Session = Depends(get_session),
):
    items = session.exec(
        select(Amenity).order_by(Amenity.display_order.asc(), Amenity.name.asc())
    ).all()
    usage = _count_amenity_usage(session)
    return [_to_admin_read(item, usage.get(item.name, 0)) for item in items]


@router.post("", response_model=AmenityAdminRead, status_code=201)
def create_amenity(
    payload: AmenityCreate,
    _: User = Depends(require_permission("amenities.manage")),
    session: Session = Depends(get_session),
):
    name = _normalize_name(payload.name)
    existing = session.exec(
        select(Amenity).where(func.lower(Amenity.name) == name.lower())
    ).first()
    if existing:
        raise HTTPException(
            status_code=409,
            detail="An amenity with this name already exists.",
        )

    display_order = payload.display_order
    if display_order is None:
        max_order = session.exec(select(func.max(Amenity.display_order))).one()
        display_order = (max_order or 0) + 1

    now = datetime.utcnow()
    amenity = Amenity(
        id=new_id(),
        name=name,
        icon=(payload.icon or "check-circle-2").strip() or "check-circle-2",
        category=(payload.category or "General").strip() or "General",
        is_active=payload.is_active,
        display_order=display_order,
        created_at=now,
        updated_at=now,
    )
    session.add(amenity)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail="An amenity with this name already exists.",
        )
    session.refresh(amenity)
    usage = _count_amenity_usage(session)
    return _to_admin_read(amenity, usage.get(amenity.name, 0))


@router.patch("/{amenity_id}", response_model=AmenityAdminRead)
def update_amenity(
    amenity_id: str,
    payload: AmenityUpdate,
    _: User = Depends(require_permission("amenities.manage")),
    session: Session = Depends(get_session),
):
    amenity = session.get(Amenity, amenity_id)
    if not amenity:
        raise HTTPException(status_code=404, detail="Amenity not found")

    old_name = amenity.name
    if payload.name is not None:
        new_name = _normalize_name(payload.name)
        conflict = session.exec(
            select(Amenity).where(
                func.lower(Amenity.name) == new_name.lower(),
                Amenity.id != amenity_id,
            )
        ).first()
        if conflict:
            raise HTTPException(
                status_code=409,
                detail="An amenity with this name already exists.",
            )
        amenity.name = new_name

    if payload.icon is not None:
        amenity.icon = payload.icon.strip() or "check-circle-2"
    if payload.category is not None:
        amenity.category = payload.category.strip() or "General"
    if payload.is_active is not None:
        amenity.is_active = payload.is_active
    if payload.display_order is not None:
        amenity.display_order = payload.display_order

    amenity.updated_at = datetime.utcnow()
    session.add(amenity)

    if old_name != amenity.name:
        props = session.exec(select(Property)).all()
        for prop in props:
            if not prop.amenities or old_name not in prop.amenities:
                continue
            updated_list: List[str] = []
            seen: set[str] = set()
            for item in prop.amenities:
                mapped = amenity.name if item == old_name else item
                if mapped not in seen:
                    seen.add(mapped)
                    updated_list.append(mapped)
            # Assign a new list instance so SQLAlchemy marks the JSON column dirty.
            prop.amenities = updated_list
            session.add(prop)

    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(
            status_code=409,
            detail="An amenity with this name already exists.",
        )

    session.refresh(amenity)
    usage = _count_amenity_usage(session)
    return _to_admin_read(amenity, usage.get(amenity.name, 0))


@router.delete("/{amenity_id}")
def delete_amenity(
    amenity_id: str,
    _: User = Depends(require_permission("amenities.manage")),
    session: Session = Depends(get_session),
):
    amenity = session.get(Amenity, amenity_id)
    if not amenity:
        raise HTTPException(status_code=404, detail="Amenity not found")

    usage = _count_amenity_usage(session)
    affected_properties = usage.get(amenity.name, 0)
    session.delete(amenity)
    session.commit()
    return {
        "deleted": True,
        "id": amenity_id,
        "affected_properties": affected_properties,
    }
