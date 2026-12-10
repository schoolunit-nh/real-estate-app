from datetime import datetime
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, or_, select

from ..database import get_session
from ..models.chat import InquiryMessage, InquiryThread
from ..models.property import Property
from ..models.user import User
from ..rbac import has_permission, require_permission
from ..schemas.chat import (
    InquiryCreate,
    InquiryMessageCreate,
    InquiryMessageRead,
    InquiryThreadRead,
)
from ..security import consume_ws_ticket, issue_ws_ticket, new_id, resolve_token, utc_now
from ..services.hydrators import (
    load_properties_map,
    load_users_map,
    to_property_tiny,
    to_user_public_profile,
)
from ..services.notifications import notify_user
from ..ws_manager import manager

router = APIRouter(tags=["inquiries"])

MAX_MESSAGE_LENGTH = 4000


def _hydrate_threads(
    session: Session,
    threads: list[InquiryThread],
    viewer_id: Optional[str] = None,
) -> list[InquiryThreadRead]:
    if not threads:
        return []
    props = load_properties_map(session, (t.property_id for t in threads))
    uid_set = set()
    for t in threads:
        uid_set.update([t.customer_id, t.agent_or_landlord_id])
    users = load_users_map(session, uid_set)

    thread_ids = [t.id for t in threads]
    all_msgs = session.exec(
        select(InquiryMessage)
        .where(InquiryMessage.thread_id.in_(thread_ids))
        .order_by(InquiryMessage.sent_at.desc())
    ).all()
    last_msg_by_thread: Dict[str, InquiryMessage] = {}
    msgs_by_thread: Dict[str, List[InquiryMessage]] = {tid: [] for tid in thread_ids}
    for m in all_msgs:
        if m.thread_id not in last_msg_by_thread:
            last_msg_by_thread[m.thread_id] = m
        msgs_by_thread[m.thread_id].append(m)

    result = []
    for t in threads:
        last_msg = last_msg_by_thread.get(t.id)
        unread = 0
        if viewer_id:
            if viewer_id == t.customer_id:
                watermark = t.customer_last_read_at
            elif viewer_id == t.agent_or_landlord_id:
                watermark = t.partner_last_read_at
            else:
                watermark = None
            if viewer_id in {t.customer_id, t.agent_or_landlord_id}:
                for m in msgs_by_thread.get(t.id, ()):
                    if m.sender_id != viewer_id and (watermark is None or m.sent_at > watermark):
                        unread += 1

        result.append(
            InquiryThreadRead(
                id=t.id,
                property_id=t.property_id,
                customer_id=t.customer_id,
                agent_or_landlord_id=t.agent_or_landlord_id,
                subject=t.subject,
                updated_at=t.updated_at,
                property=to_property_tiny(props.get(t.property_id)),
                customer=to_user_public_profile(users.get(t.customer_id)),
                partner=to_user_public_profile(users.get(t.agent_or_landlord_id)),
                last_message=last_msg.content if last_msg else None,
                unread_count=unread,
            )
        )
    return result


def _hydrate_messages(session: Session, messages: list[InquiryMessage]) -> list[InquiryMessageRead]:
    users = load_users_map(session, (m.sender_id for m in messages))
    return [
        InquiryMessageRead(
            id=m.id,
            thread_id=m.thread_id,
            sender_id=m.sender_id,
            sender_name=users[m.sender_id].name if m.sender_id in users else "User",
            sender_role=users[m.sender_id].role if m.sender_id in users else "customer",
            content=m.content,
            sent_at=m.sent_at,
        )
        for m in messages
    ]


def _notify_inquiry_recipient(
    session: Session,
    *,
    thread: InquiryThread,
    sender: User,
    content: str,
) -> None:
    recipient_id = (
        thread.agent_or_landlord_id
        if sender.id == thread.customer_id
        else thread.customer_id
    )
    if recipient_id == sender.id:
        return
    recipient = session.get(User, recipient_id)
    if not recipient or not recipient.is_active:
        return
    snippet = content[:140] + ("..." if len(content) > 140 else "")
    notify_user(
        session,
        user=recipient,
        category="inquiry",
        title=f"New message from {sender.name}",
        body=snippet,
        target_route=f"/messages?thread={thread.id}",
        send_push=True,
        send_email=False,
        metadata={"thread_id": thread.id, "property_id": thread.property_id},
    )


def _mark_thread_read(thread: InquiryThread, user_id: str, when: datetime) -> bool:
    changed = False
    if user_id == thread.customer_id:
        if thread.customer_last_read_at is None or when > thread.customer_last_read_at:
            thread.customer_last_read_at = when
            changed = True
    elif user_id == thread.agent_or_landlord_id:
        if thread.partner_last_read_at is None or when > thread.partner_last_read_at:
            thread.partner_last_read_at = when
            changed = True
    return changed


@router.get("/api/inquiries", response_model=List[InquiryThreadRead])
def list_inquiries(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_permission("chat.access")),
    session: Session = Depends(get_session),
):
    if user.role == "admin":
        stmt = select(InquiryThread).order_by(InquiryThread.updated_at.desc())
    else:
        stmt = (
            select(InquiryThread)
            .where(
                or_(
                    InquiryThread.customer_id == user.id,
                    InquiryThread.agent_or_landlord_id == user.id,
                )
            )
            .order_by(InquiryThread.updated_at.desc())
        )
    stmt = stmt.offset(offset).limit(limit)
    return _hydrate_threads(session, session.exec(stmt).all(), viewer_id=user.id)


@router.post("/api/inquiries", response_model=InquiryThreadRead, status_code=201)
async def start_or_get_inquiry(
    payload: InquiryCreate,
    user: User = Depends(require_permission("chat.access")),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, payload.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail="Inquiries can only be started on published listings")

    partner_id = prop.agent_id or prop.landlord_id or prop.created_by_id
    if partner_id == user.id:
        raise HTTPException(status_code=400, detail="You cannot start an inquiry on your own listing")

    existing = session.exec(
        select(InquiryThread).where(
            InquiryThread.property_id == prop.id,
            InquiryThread.customer_id == user.id,
        )
    ).first()

    now = utc_now()
    created_msg: Optional[InquiryMessage] = None
    if existing:
        thread = existing
        # Only append a custom message on an existing thread if the caller passed one explicitly
        # and it doesn't match the immediately preceding message (prevents duplicate boilerplate spam).
        clean_initial = payload.initial_message.strip()
        if clean_initial:
            if len(clean_initial) > MAX_MESSAGE_LENGTH:
                raise HTTPException(status_code=422, detail="Message exceeds maximum length")
            last_msg = session.exec(
                select(InquiryMessage)
                .where(InquiryMessage.thread_id == thread.id)
                .order_by(InquiryMessage.sent_at.desc())
            ).first()
            if not last_msg or last_msg.content != clean_initial:
                created_msg = InquiryMessage(
                    id=new_id(),
                    thread_id=thread.id,
                    sender_id=user.id,
                    content=clean_initial,
                    sent_at=now,
                )
                thread.updated_at = now
                _mark_thread_read(thread, user.id, now)
                session.add(created_msg)
                session.add(thread)
    else:
        thread = InquiryThread(
            id=new_id(),
            property_id=prop.id,
            customer_id=user.id,
            agent_or_landlord_id=partner_id,
            subject=f"Inquiry: {prop.title}",
            customer_last_read_at=now,
            updated_at=now,
        )
        clean_initial = payload.initial_message.strip()
        if len(clean_initial) > MAX_MESSAGE_LENGTH:
            raise HTTPException(status_code=422, detail="Message exceeds maximum length")
        session.add(thread)
        try:
            session.flush()
        except IntegrityError:
            session.rollback()
            thread = session.exec(
                select(InquiryThread).where(
                    InquiryThread.property_id == prop.id,
                    InquiryThread.customer_id == user.id,
                )
            ).one()
            clean_initial = ""
        if clean_initial:
            created_msg = InquiryMessage(
                id=new_id(),
                thread_id=thread.id,
                sender_id=user.id,
                content=clean_initial,
                sent_at=now,
            )
            session.add(created_msg)

    if created_msg:
        _notify_inquiry_recipient(session, thread=thread, sender=user, content=created_msg.content)

    session.commit()
    session.refresh(thread)
    if created_msg:
        session.refresh(created_msg)
        hydrated_msg = _hydrate_messages(session, [created_msg])[0]
        await manager.broadcast(thread.id, hydrated_msg.model_dump(mode="json"))

    return _hydrate_threads(session, [thread], viewer_id=user.id)[0]


@router.get("/api/inquiries/{thread_id}/messages", response_model=List[InquiryMessageRead])
def list_messages(
    thread_id: str,
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: User = Depends(require_permission("chat.access")),
    session: Session = Depends(get_session),
):
    thread = session.get(InquiryThread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    if user.role != "admin" and user.id not in {thread.customer_id, thread.agent_or_landlord_id}:
        raise HTTPException(status_code=403, detail="Not authorized to read this thread")

    if _mark_thread_read(thread, user.id, utc_now()):
        session.add(thread)
        session.commit()

    msgs = session.exec(
        select(InquiryMessage)
        .where(InquiryMessage.thread_id == thread_id)
        .order_by(InquiryMessage.sent_at.asc())
        .offset(offset)
        .limit(limit)
    ).all()
    return _hydrate_messages(session, msgs)


@router.post("/api/inquiries/{thread_id}/read")
def mark_inquiry_read(
    thread_id: str,
    user: User = Depends(require_permission("chat.access")),
    session: Session = Depends(get_session),
):
    thread = session.get(InquiryThread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    if user.role != "admin" and user.id not in {thread.customer_id, thread.agent_or_landlord_id}:
        raise HTTPException(status_code=403, detail="Not authorized to access this thread")
    if _mark_thread_read(thread, user.id, utc_now()):
        session.add(thread)
        session.commit()
    return {"read": True}


@router.post("/api/inquiries/{thread_id}/ws-ticket")
def create_ws_ticket(
    thread_id: str,
    user: User = Depends(require_permission("chat.access")),
    session: Session = Depends(get_session),
):
    thread = session.get(InquiryThread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    if user.role != "admin" and user.id not in {thread.customer_id, thread.agent_or_landlord_id}:
        raise HTTPException(status_code=403, detail="Not authorized for this thread")
    return {"ticket": issue_ws_ticket(user.id, thread.id)}


@router.post("/api/inquiries/{thread_id}/messages", response_model=InquiryMessageRead, status_code=201)
async def send_message(
    thread_id: str,
    payload: InquiryMessageCreate,
    user: User = Depends(require_permission("chat.access")),
    session: Session = Depends(get_session),
):
    thread = session.get(InquiryThread, thread_id)
    if not thread:
        raise HTTPException(status_code=404, detail="Thread not found")
    if user.role != "admin" and user.id not in {thread.customer_id, thread.agent_or_landlord_id}:
        raise HTTPException(status_code=403, detail="Not authorized to post to this thread")
    content = payload.content.strip()
    if not content:
        raise HTTPException(status_code=400, detail="Message content cannot be empty")
    if len(content) > MAX_MESSAGE_LENGTH:
        raise HTTPException(status_code=422, detail="Message exceeds maximum length")

    now = utc_now()
    msg = InquiryMessage(
        id=new_id(),
        thread_id=thread.id,
        sender_id=user.id,
        content=content,
        sent_at=now,
    )
    thread.updated_at = now
    _mark_thread_read(thread, user.id, now)
    session.add(msg)
    session.add(thread)
    _notify_inquiry_recipient(session, thread=thread, sender=user, content=content)
    session.commit()
    session.refresh(msg)

    hydrated = _hydrate_messages(session, [msg])[0]
    await manager.broadcast(thread.id, hydrated.model_dump(mode="json"))
    return hydrated


@router.websocket("/ws/inquiries/{thread_id}")
async def inquiry_socket(
    websocket: WebSocket,
    thread_id: str,
    ticket: str | None = None,
    token: str | None = None,
    session: Session = Depends(get_session),
):
    bind = session.get_bind()
    user_id = consume_ws_ticket(ticket, thread_id) if ticket else resolve_token(session, token)
    user = session.get(User, user_id) if user_id else None
    thread = session.get(InquiryThread, thread_id)
    is_authorized = bool(
        user
        and user.is_active
        and not user.is_suspended
        and has_permission(user.role, "chat.access")
        and thread
        and (user.role == "admin" or user.id in {thread.customer_id, thread.agent_or_landlord_id})
    )
    sender_id = user.id if user else None
    session.close()

    if not is_authorized or not sender_id:
        await websocket.accept()
        await websocket.close(code=4401)
        return

    await manager.connect(thread_id, websocket)
    try:
        while True:
            try:
                data = await websocket.receive_json()
            except WebSocketDisconnect:
                raise
            except Exception:
                await websocket.send_json({"error": "Invalid JSON message frame"})
                continue

            if not isinstance(data, dict):
                await websocket.send_json({"error": "Message payload must be a JSON object"})
                continue

            content = str(data.get("content", "")).strip()
            if not content:
                continue
            if len(content) > MAX_MESSAGE_LENGTH:
                await websocket.send_json({"error": "Message exceeds 4000 characters"})
                continue

            with Session(bind) as msg_session:
                current = msg_session.get(User, sender_id)
                if not current or not current.is_active or current.is_suspended:
                    await websocket.close(code=4401)
                    break
                now = utc_now()
                msg = InquiryMessage(
                    id=new_id(),
                    thread_id=thread_id,
                    sender_id=sender_id,
                    content=content,
                    sent_at=now,
                )
                thread = msg_session.get(InquiryThread, thread_id)
                if not thread:
                    await websocket.close(code=4404)
                    break
                thread.updated_at = now
                _mark_thread_read(thread, sender_id, now)
                msg_session.add(thread)
                msg_session.add(msg)
                _notify_inquiry_recipient(msg_session, thread=thread, sender=current, content=content)
                msg_session.commit()
                msg_session.refresh(msg)
                hydrated = _hydrate_messages(msg_session, [msg])[0]
            await manager.broadcast(thread_id, hydrated.model_dump(mode="json"))
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(thread_id, websocket)
