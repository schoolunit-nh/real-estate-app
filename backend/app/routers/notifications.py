from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, field_serializer
from sqlmodel import Session, SQLModel, select

from ..database import get_session
from ..models.notification import Notification, NotificationDeliveryLog, PushDeviceToken
from ..models.user import User
from ..rbac import get_current_user
from ..security import format_utc_iso, new_id, utc_now

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


class NotificationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    category: str
    title: str
    body: str
    target_route: str
    metadata: Dict[str, Any] = {}
    is_read: bool
    created_at: datetime

    @field_serializer("created_at")
    def _ser_created(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)


class PushTokenRegister(SQLModel):
    token: str
    device_label: str = "web"


class DeliveryLogRead(SQLModel):
    id: str
    notification_id: str
    channel: str
    recipient: str
    status: str
    provider_response: str
    created_at: datetime


def _to_read(n: Notification) -> NotificationRead:
    return NotificationRead(
        id=n.id,
        category=n.category,
        title=n.title,
        body=n.body,
        target_route=n.target_route,
        metadata=n.metadata_json or {},
        is_read=n.is_read,
        created_at=n.created_at,
    )


@router.get("", response_model=List[NotificationRead])
def list_notifications(
    unread_only: bool = False,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read == False)  # noqa: E712
    stmt = stmt.order_by(Notification.created_at.desc()).limit(50)
    return [_to_read(n) for n in session.exec(stmt).all()]


@router.patch("/{notification_id}/read", response_model=NotificationRead)
def mark_notification_read(
    notification_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    notif = session.get(Notification, notification_id)
    if not notif or notif.user_id != user.id:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    session.add(notif)
    session.commit()
    session.refresh(notif)
    return _to_read(notif)


@router.post("/read-all")
def mark_all_read(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(Notification).where(
            Notification.user_id == user.id,
            Notification.is_read == False,  # noqa: E712
        )
    ).all()
    for row in rows:
        row.is_read = True
        session.add(row)
    session.commit()
    return {"marked_read": len(rows)}


@router.post("/push-tokens", status_code=201)
def register_push_token(
    payload: PushTokenRegister,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    token_str = payload.token.strip()
    if not token_str:
        raise HTTPException(status_code=400, detail="Token is required")
    existing = session.exec(
        select(PushDeviceToken).where(PushDeviceToken.token == token_str)
    ).first()
    if existing:
        existing.user_id = user.id
        existing.device_label = payload.device_label
        existing.last_seen_at = datetime.utcnow()
        session.add(existing)
    else:
        session.add(
            PushDeviceToken(
                id=new_id(),
                user_id=user.id,
                token=token_str,
                device_label=payload.device_label,
            )
        )
    session.commit()
    return {"registered": True}


@router.delete("/push-tokens", status_code=204)
def unregister_push_token_query(
    token: str = Query(...),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    existing = session.exec(
        select(PushDeviceToken).where(
            PushDeviceToken.token == token,
            PushDeviceToken.user_id == user.id,
        )
    ).first()
    if existing:
        session.delete(existing)
        session.commit()
    return None


@router.delete("/push-tokens/{token}", status_code=204)
def unregister_push_token(
    token: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    existing = session.exec(
        select(PushDeviceToken).where(
            PushDeviceToken.token == token,
            PushDeviceToken.user_id == user.id,
        )
    ).first()
    if existing:
        session.delete(existing)
        session.commit()
    return None


@router.get("/{notification_id}/delivery-logs", response_model=List[DeliveryLogRead])
def list_delivery_logs(
    notification_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    notif = session.get(Notification, notification_id)
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    if notif.user_id != user.id and user.role != "admin":
        raise HTTPException(status_code=403, detail="Not authorized")
    rows = session.exec(
        select(NotificationDeliveryLog)
        .where(NotificationDeliveryLog.notification_id == notification_id)
        .order_by(NotificationDeliveryLog.created_at.asc())
    ).all()
    return [DeliveryLogRead.model_validate(r) for r in rows]
