from datetime import timedelta
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from sqlmodel import SQLModel, Session, create_engine, select

from app import cron_tasks
from app.models.notification import Notification, NotificationDeliveryLog
from app.models.user import User, UserSession
from app.security import utc_now
from app.services.notifications import DeliveryResult


class CronTasksTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(self.tmp_dir.name) / "cron_test.db"
        self.engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
        SQLModel.metadata.create_all(self.engine)

    def tearDown(self) -> None:
        self.engine.dispose()
        self.tmp_dir.cleanup()

    def test_cleanup_sessions_removes_only_expired_rows(self) -> None:
        now = utc_now()
        with Session(self.engine) as session:
            user = User(
                id="u1",
                name="Session User",
                email="u1@example.com",
                password_hash="hash",
                role="customer",
            )
            session.add(user)
            session.add(UserSession(token="expired_tok", user_id="u1", expires_at=now - timedelta(minutes=5)))
            session.add(UserSession(token="active_tok", user_id="u1", expires_at=now + timedelta(days=1)))
            session.commit()

            deleted = cron_tasks.run_cleanup_sessions(session, now=now)
            remaining = [row.token for row in session.exec(select(UserSession)).all()]

        self.assertEqual(deleted, 1)
        self.assertEqual(remaining, ["active_tok"])

    def test_flush_notifications_processes_only_stale_queued_rows(self) -> None:
        now = utc_now()
        with Session(self.engine) as session:
            user = User(
                id="u2",
                name="Notify User",
                email="u2@example.com",
                password_hash="hash",
                role="customer",
            )
            notif = Notification(
                id="n1",
                user_id="u2",
                category="system",
                title="Stale Alert",
                body="Retry me",
                target_route="/",
            )
            stale_log = NotificationDeliveryLog(
                id="log_stale",
                notification_id="n1",
                channel="email_smtp",
                recipient="u2@example.com",
                status="queued",
                provider_response="Queued email delivery via cPanel / SMTP.",
                created_at=now - timedelta(minutes=3),
            )
            fresh_log = NotificationDeliveryLog(
                id="log_fresh",
                notification_id="n1",
                channel="email_smtp",
                recipient="u2@example.com",
                status="queued",
                provider_response="Queued email delivery via cPanel / SMTP.",
                created_at=now - timedelta(seconds=10),
            )
            session.add(user)
            session.add(notif)
            session.add(stale_log)
            session.add(fresh_log)
            session.commit()

            mock_provider = MagicMock()
            mock_provider.send.return_value = DeliveryResult(
                channel="email_smtp",
                status="sent",
                response="SMTP accepted by mail.jajarent.com:465",
            )

            with patch(
                "app.services.notifications.dispatcher.EmailProviderFactory.create",
                return_value=mock_provider,
            ):
                processed = cron_tasks.run_flush_notifications(session, min_age_seconds=60, now=now)

            self.assertEqual(processed, 1)
            mock_provider.send.assert_called_once_with("u2@example.com", "Stale Alert", "Retry me")
            stale_after = session.get(NotificationDeliveryLog, "log_stale")
            fresh_after = session.get(NotificationDeliveryLog, "log_fresh")
            self.assertEqual(stale_after.status, "sent")
            self.assertEqual(fresh_after.status, "queued")

    def test_expire_inspections_runs_cleanly_on_empty_db(self) -> None:
        with Session(self.engine) as session:
            count = cron_tasks.run_expire_inspections(session)
        self.assertEqual(count, 0)


if __name__ == "__main__":
    unittest.main()
