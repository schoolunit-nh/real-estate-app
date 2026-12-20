import argparse
from contextlib import contextmanager
from datetime import datetime
import os
from pathlib import Path
import tempfile
from typing import Iterator, Optional, Sequence

from sqlmodel import Session, select

from .database import engine
from .models.user import UserSession
from .security import format_utc_iso, utc_now
from .services.booking_payments import expire_overdue_inspections
from .services.notifications import flush_stale_queued_deliveries, wait_for_pending_dispatches

try:
    import fcntl
except ImportError:  # Windows
    fcntl = None  # type: ignore[assignment]


@contextmanager
def _cron_lock(lock_name: str = "jajarent_cron.lock") -> Iterator[bool]:
    """Acquire a non-blocking advisory lock on Linux/cPanel so overlapping cron runs skip cleanly."""
    if fcntl is None:
        yield True
        return

    lock_path = Path(tempfile.gettempdir()) / lock_name
    with open(lock_path, "a+", encoding="utf-8") as handle:
        try:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
            return
        try:
            yield True
        finally:
            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)


def run_expire_inspections(session: Session, now: Optional[datetime] = None) -> int:
    """Expire overdue viewing bookings and emit timeout notifications."""
    return expire_overdue_inspections(session, now=now, commit=True)


def run_flush_notifications(
    session: Session,
    *,
    min_age_seconds: int = 60,
    now: Optional[datetime] = None,
) -> int:
    """Deliver any NotificationDeliveryLog entries left stuck in 'queued' status."""
    return flush_stale_queued_deliveries(session, min_age_seconds=min_age_seconds, now=now)


def run_cleanup_sessions(session: Session, now: Optional[datetime] = None) -> int:
    """Delete expired UserSession bearer tokens."""
    current = now or utc_now()
    expired = session.exec(select(UserSession).where(UserSession.expires_at < current)).all()
    count = len(expired)
    for row in expired:
        session.delete(row)
    if count > 0:
        session.commit()
    return count


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Periodic JajaRent maintenance & queue tasks for cPanel Cron.")
    parser.add_argument(
        "--expire-inspections",
        action="store_true",
        help="Expire overdue viewing bookings and notify affected users.",
    )
    parser.add_argument(
        "--flush-notifications",
        action="store_true",
        help="Deliver stale queued email/push notifications.",
    )
    parser.add_argument(
        "--cleanup-sessions",
        action="store_true",
        help="Remove expired UserSession rows.",
    )
    args = parser.parse_args(argv)

    run_all = not (args.expire_inspections or args.flush_notifications or args.cleanup_sessions)
    expired_inspections = 0
    flushed_notifications = 0
    cleaned_sessions = 0

    with _cron_lock(os.getenv("JAJARENT_CRON_LOCK", "jajarent_cron.lock")) as acquired:
        stamp = format_utc_iso(utc_now())
        if not acquired:
            print(f"[{stamp}] cron skipped: previous run still holds lock")
            return 0

        now = utc_now()
        with Session(engine) as session:
            if run_all or args.expire_inspections:
                expired_inspections = run_expire_inspections(session, now=now)
            if run_all or args.flush_notifications:
                flushed_notifications = run_flush_notifications(session, now=now)
            if run_all or args.cleanup_sessions:
                cleaned_sessions = run_cleanup_sessions(session, now=now)

        # Ensure any background emails/pushes spawned during expiration finish before exiting.
        wait_for_pending_dispatches(timeout=20.0)

        done_stamp = format_utc_iso(utc_now())
        print(
            f"[{done_stamp}] cron complete: "
            f"expired_inspections={expired_inspections} "
            f"flushed_notifications={flushed_notifications} "
            f"cleaned_sessions={cleaned_sessions}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
