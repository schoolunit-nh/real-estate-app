import json
from pathlib import Path
from typing import List

from sqlmodel import Session, select

from ...config import get_settings
from ...models.notification import PushDeviceToken

_firebase_initialized = False


def _ensure_firebase_app() -> bool:
    global _firebase_initialized
    if _firebase_initialized:
        return True
    settings = get_settings()
    if not settings.firebase_credentials_json:
        return False
    try:
        import firebase_admin  # type: ignore
        from firebase_admin import credentials  # type: ignore

        if not firebase_admin._apps:
            raw = settings.firebase_credentials_json.strip()
            if raw.startswith("{"):
                cred = credentials.Certificate(json.loads(raw))
            elif Path(raw).exists():
                cred = credentials.Certificate(raw)
            else:
                return False
            firebase_admin.initialize_app(cred)
        _firebase_initialized = True
        return True
    except Exception:
        return False


def get_user_push_tokens(session: Session, user_id: str) -> List[str]:
    """Return all registered FCM device tokens for a user."""
    return [
        row.token
        for row in session.exec(
            select(PushDeviceToken).where(PushDeviceToken.user_id == user_id)
        ).all()
    ]


def send_fcm_push(
    session: Session,
    user_id: str,
    title: str,
    body: str,
    target_route: str,
) -> tuple[str, str]:
    tokens = get_user_push_tokens(session, user_id)
    if not tokens:
        return ("skipped_unconfigured", "No registered FCM web device tokens for user.")
    if not _ensure_firebase_app():
        return ("simulated", f"FCM credentials not configured; would push to {len(tokens)} device(s).")
    try:
        from firebase_admin import messaging  # type: ignore

        message = messaging.MulticastMessage(
            tokens=tokens,
            notification=messaging.Notification(title=title, body=body),
            webpush=messaging.WebpushConfig(
                fcm_options=messaging.WebpushFCMOptions(link=target_route)
            ),
            data={"target_route": target_route},
        )
        batch = messaging.send_each_for_multicast(message)
        return (
            "sent" if batch.success_count > 0 else "failed",
            f"success={batch.success_count}, failure={batch.failure_count}",
        )
    except Exception as exc:
        return ("failed", str(exc)[:300])
