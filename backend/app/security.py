from datetime import datetime, timedelta, timezone
import secrets
from typing import Dict, Optional, Tuple

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from sqlmodel import Session, select
import ulid

from .models.user import UserSession

_hasher = PasswordHasher()
SESSION_TTL_DAYS = 14
WS_TICKET_TTL_SECONDS = 30
_ws_tickets: Dict[str, Tuple[str, str, datetime]] = {}


def utc_now() -> datetime:
    """Return current UTC time as a naive datetime for consistent DB storage."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_utc_naive(dt: datetime) -> datetime:
    """Normalize aware or naive datetime to naive UTC."""
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def format_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    """Serialize a naive UTC datetime with explicit 'Z' suffix."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    return dt.isoformat() + "Z"


def new_id() -> str:
    return ulid.new().str


def hash_password(raw_password: str) -> str:
    return _hasher.hash(raw_password)


def verify_password(raw_password: str, password_hash: str) -> bool:
    if not password_hash:
        return False
    try:
        return _hasher.verify(password_hash, raw_password)
    except (VerifyMismatchError, InvalidHashError):
        return False


def issue_token(session: Session, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    record = UserSession(
        token=token,
        user_id=user_id,
        expires_at=utc_now() + timedelta(days=SESSION_TTL_DAYS),
    )
    session.add(record)
    session.commit()
    return token


def resolve_token(session: Session, token: Optional[str]) -> Optional[str]:
    if not token:
        return None
    record = session.exec(
        select(UserSession).where(UserSession.token == token)
    ).first()
    if not record:
        return None
    if record.expires_at < utc_now():
        session.delete(record)
        session.commit()
        return None
    return record.user_id


def revoke_token(session: Session, token: str) -> None:
    record = session.exec(
        select(UserSession).where(UserSession.token == token)
    ).first()
    if record:
        session.delete(record)
        session.commit()


def revoke_user_sessions(session: Session, user_id: str) -> None:
    rows = session.exec(
        select(UserSession).where(UserSession.user_id == user_id)
    ).all()
    for row in rows:
        session.delete(row)


def _prune_ws_tickets(now: datetime) -> None:
    expired = [k for k, (_, _, exp) in _ws_tickets.items() if exp <= now]
    for k in expired:
        _ws_tickets.pop(k, None)


def issue_ws_ticket(user_id: str, thread_id: str) -> str:
    now = utc_now()
    _prune_ws_tickets(now)
    ticket = secrets.token_urlsafe(24)
    _ws_tickets[ticket] = (user_id, thread_id, now + timedelta(seconds=WS_TICKET_TTL_SECONDS))
    return ticket


def consume_ws_ticket(ticket: Optional[str], thread_id: str) -> Optional[str]:
    if not ticket:
        return None
    now = utc_now()
    _prune_ws_tickets(now)
    entry = _ws_tickets.pop(ticket, None)
    if not entry:
        return None
    user_id, bound_thread_id, expires_at = entry
    if expires_at <= now or bound_thread_id != thread_id:
        return None
    return user_id
