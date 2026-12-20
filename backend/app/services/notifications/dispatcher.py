from datetime import datetime, timedelta
import threading
import time
from typing import Any, Callable, Dict, Optional

from sqlmodel import Session, select

from ...config import Settings, get_settings
from ...models.notification import Notification, NotificationDeliveryLog
from ...models.user import User
from ...security import new_id, utc_now
from .email_factory import EmailProviderFactory
from .push_service import _ensure_firebase_app, get_user_push_tokens, send_fcm_push

_pending_threads: set[threading.Thread] = set()
_pending_lock = threading.Lock()


def _spawn_background(target: Callable[[], None]) -> threading.Thread:
    """Start a tracked daemon thread so CLI/cron processes can wait before exiting."""

    def _wrapped() -> None:
        try:
            target()
        finally:
            with _pending_lock:
                _pending_threads.discard(threading.current_thread())

    thread = threading.Thread(target=_wrapped, daemon=True)
    with _pending_lock:
        _pending_threads.add(thread)
    thread.start()
    return thread


def wait_for_pending_dispatches(timeout: float = 20.0) -> None:
    """Block until in-flight background notification threads finish or timeout elapses."""
    deadline = time.monotonic() + timeout
    while True:
        with _pending_lock:
            threads = list(_pending_threads)
        if not threads:
            return
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return
        for thread in threads:
            thread.join(timeout=max(0.05, min(0.5, deadline - time.monotonic())))
            if time.monotonic() >= deadline:
                return


def send_transactional_email(
    to_email: str,
    subject: str,
    body: str,
    settings: Optional[Settings] = None,
) -> tuple[str, str, str]:
    """Send an email synchronously via the factory-selected provider; returns (channel, status, response)."""
    provider = EmailProviderFactory.create(settings)
    result = provider.send(to_email, subject, body)
    return (result.channel, result.status, result.response)


def flush_stale_queued_deliveries(
    session: Session,
    *,
    min_age_seconds: int = 60,
    limit: int = 100,
    now: Optional[datetime] = None,
) -> int:
    """Retry/deliver NotificationDeliveryLog rows left in 'queued' state after worker restarts."""
    cutoff = (now or utc_now()) - timedelta(seconds=min_age_seconds)
    rows = session.exec(
        select(NotificationDeliveryLog)
        .where(
            NotificationDeliveryLog.status == "queued",
            NotificationDeliveryLog.created_at <= cutoff,
        )
        .order_by(NotificationDeliveryLog.created_at.asc())
        .limit(limit)
    ).all()

    if not rows:
        return 0

    provider = EmailProviderFactory.create()
    processed = 0
    for row in rows:
        notif = session.get(Notification, row.notification_id)
        if not notif:
            row.status = "failed"
            row.provider_response = "Parent notification missing."
            session.add(row)
            processed += 1
            continue

        if row.channel in {"email_smtp", "email_resend"}:
            result = provider.send(row.recipient, notif.title, notif.body)
            row.channel = result.channel
            row.status = result.status
            row.provider_response = result.response
            session.add(row)
            processed += 1
        elif row.channel == "fcm_push":
            p_status, p_resp = send_fcm_push(
                session,
                notif.user_id,
                notif.title,
                notif.body,
                notif.target_route,
            )
            row.status = p_status
            row.provider_response = p_resp
            session.add(row)
            processed += 1

    if processed > 0:
        session.commit()
    return processed


def notify_user(
    session: Session,
    *,
    user: User,
    category: str,
    title: str,
    body: str,
    target_route: str = "/",
    send_push: bool = True,
    send_email: bool = False,
    metadata: Optional[Dict[str, Any]] = None,
) -> Notification:
    """Persist an in-app notification and dispatch FCM Push & Email (via factory) with delivery logging."""
    notif = Notification(
        id=new_id(),
        user_id=user.id,
        category=category,
        title=title,
        body=body,
        target_route=target_route,
        metadata_json=metadata or {},
        is_read=False,
    )
    session.add(notif)
    session.flush()

    session.add(
        NotificationDeliveryLog(
            id=new_id(),
            notification_id=notif.id,
            channel="in_app",
            recipient=user.id,
            status="sent",
            provider_response="stored",
        )
    )

    if send_push:
        tokens = get_user_push_tokens(session, user.id)
        if not tokens:
            p_status, p_resp = ("skipped_unconfigured", "No registered FCM web device tokens for user.")
        elif not _ensure_firebase_app():
            p_status, p_resp = ("simulated", f"FCM credentials not configured; would push to {len(tokens)} device(s).")
        else:
            p_status, p_resp = ("queued", f"Queued FCM push for {len(tokens)} device(s).")

        push_log = NotificationDeliveryLog(
            id=new_id(),
            notification_id=notif.id,
            channel="fcm_push",
            recipient=user.id,
            status=p_status,
            provider_response=p_resp,
        )
        session.add(push_log)

        if p_status == "queued":
            push_log_id = push_log.id
            uid = user.id
            bind = session.get_bind()

            def _bg_push() -> None:
                try:
                    with Session(bind) as bg_session:
                        s_status, s_resp = send_fcm_push(bg_session, uid, title, body, target_route)
                        row = bg_session.get(NotificationDeliveryLog, push_log_id)
                        if row:
                            row.status = s_status
                            row.provider_response = s_resp
                            bg_session.add(row)
                            bg_session.commit()
                except Exception:
                    pass

            _spawn_background(_bg_push)

    if send_email:
        settings = get_settings()
        provider = EmailProviderFactory.create(settings)
        if not user.email:
            email_log = NotificationDeliveryLog(
                id=new_id(),
                notification_id=notif.id,
                channel=provider.channel,
                recipient=user.email,
                status="skipped_unconfigured",
                provider_response="Recipient has no email address.",
            )
            session.add(email_log)
        elif provider.is_live:
            email_log = NotificationDeliveryLog(
                id=new_id(),
                notification_id=notif.id,
                channel=provider.channel,
                recipient=user.email,
                status="queued",
                provider_response=provider.queued_message(),
            )
            session.add(email_log)

            email_log_id = email_log.id
            to_email = user.email
            bind = session.get_bind()

            def _bg_email() -> None:
                try:
                    result = provider.send(to_email, title, body)
                    with Session(bind) as bg_session:
                        row = bg_session.get(NotificationDeliveryLog, email_log_id)
                        if row:
                            row.channel = result.channel
                            row.status = result.status
                            row.provider_response = result.response
                            bg_session.add(row)
                            bg_session.commit()
                except Exception:
                    pass

            _spawn_background(_bg_email)
        else:
            result = provider.send(user.email, title, body)
            email_log = NotificationDeliveryLog(
                id=new_id(),
                notification_id=notif.id,
                channel=result.channel,
                recipient=user.email,
                status=result.status,
                provider_response=result.response,
            )
            session.add(email_log)

    return notif
