from email.message import EmailMessage
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from sqlmodel import SQLModel, Session, create_engine, select

from app.config import Settings
from app.models.notification import NotificationDeliveryLog
from app.models.user import User
from app.services import notifications
from app.services.notifications import (
    CPanelSmtpEmailProvider,
    DisabledEmailProvider,
    EmailProviderFactory,
    ResendEmailProvider,
    SimulatedEmailProvider,
)


class EmailNotificationsFactoryTests(unittest.TestCase):
    def test_factory_creates_expected_provider_classes(self) -> None:
        self.assertIsInstance(
            EmailProviderFactory.create(
                Settings(email_provider="auto", smtp_host="mail.jajarent.com", resend_api_key="re_123")
            ),
            CPanelSmtpEmailProvider,
        )
        self.assertIsInstance(
            EmailProviderFactory.create(
                Settings(email_provider="auto", smtp_host=None, resend_api_key="re_123")
            ),
            ResendEmailProvider,
        )
        self.assertIsInstance(
            EmailProviderFactory.create(
                Settings(email_provider="auto", smtp_host=None, resend_api_key=None)
            ),
            SimulatedEmailProvider,
        )
        self.assertIsInstance(
            EmailProviderFactory.create(
                Settings(email_provider="resend", smtp_host="mail.jajarent.com", resend_api_key="re_123")
            ),
            ResendEmailProvider,
        )
        self.assertIsInstance(
            EmailProviderFactory.create(
                Settings(email_provider="smtp", smtp_host=None, resend_api_key="re_123")
            ),
            SimulatedEmailProvider,
        )
        self.assertIsInstance(
            EmailProviderFactory.create(
                Settings(email_provider="none", smtp_host="mail.jajarent.com", resend_api_key="re_123")
            ),
            DisabledEmailProvider,
        )

    def test_smtp_provider_ssl(self) -> None:
        cfg = Settings(
            email_provider="smtp",
            smtp_host="mail.jajarent.com",
            smtp_port=465,
            smtp_username="notifications@jajarent.com",
            smtp_password="secret",
            smtp_use_ssl=True,
            smtp_use_tls=False,
        )
        provider = EmailProviderFactory.create(cfg)
        self.assertIsInstance(provider, CPanelSmtpEmailProvider)

        mock_server = MagicMock()
        mock_cm = MagicMock()
        mock_cm.__enter__.return_value = mock_server
        mock_cm.__exit__.return_value = False

        with patch("app.services.notifications.smtp_provider.smtplib.SMTP_SSL", return_value=mock_cm) as smtp_ssl:
            result = provider.send("buyer@example.com", "Hello", "Test body")

        self.assertEqual(result.channel, "email_smtp")
        self.assertEqual(result.status, "sent")
        self.assertIn("mail.jajarent.com:465", result.response)
        args, kwargs = smtp_ssl.call_args
        self.assertEqual(args, ("mail.jajarent.com", 465))
        self.assertEqual(kwargs.get("timeout"), 10)
        mock_server.login.assert_called_once_with("notifications@jajarent.com", "secret")
        sent_msg = mock_server.send_message.call_args.args[0]
        self.assertIsInstance(sent_msg, EmailMessage)
        self.assertEqual(sent_msg["From"], "notifications@jajarent.com")
        self.assertEqual(sent_msg["To"], "buyer@example.com")
        self.assertEqual(sent_msg["Subject"], "Hello")

    def test_smtp_provider_starttls(self) -> None:
        cfg = Settings(
            email_provider="smtp",
            email_from="no-reply@jajarent.com",
            smtp_host="mail.jajarent.com",
            smtp_port=587,
            smtp_username="notifications@jajarent.com",
            smtp_password="secret",
            smtp_use_ssl=False,
            smtp_use_tls=True,
        )
        provider = EmailProviderFactory.create(cfg)

        mock_server = MagicMock()
        mock_cm = MagicMock()
        mock_cm.__enter__.return_value = mock_server
        mock_cm.__exit__.return_value = False

        with patch("app.services.notifications.smtp_provider.smtplib.SMTP", return_value=mock_cm) as smtp_cls:
            result = provider.send("buyer@example.com", "Viewing", "Confirmed")

        self.assertEqual(result.status, "sent")
        smtp_cls.assert_called_once_with("mail.jajarent.com", 587, timeout=10)
        mock_server.starttls.assert_called_once()
        mock_server.login.assert_called_once_with("notifications@jajarent.com", "secret")
        sent_msg = mock_server.send_message.call_args.args[0]
        self.assertEqual(sent_msg["From"], "no-reply@jajarent.com")

    def test_smtp_provider_handles_failure(self) -> None:
        cfg = Settings(
            email_provider="smtp",
            smtp_host="mail.jajarent.com",
            smtp_port=465,
            smtp_username="notifications@jajarent.com",
            smtp_password="bad",
            smtp_use_ssl=True,
        )
        provider = EmailProviderFactory.create(cfg)
        with patch(
            "app.services.notifications.smtp_provider.smtplib.SMTP_SSL",
            side_effect=RuntimeError("auth failed"),
        ):
            result = provider.send("buyer@example.com", "Hi", "Body")

        self.assertEqual(result.channel, "email_smtp")
        self.assertEqual(result.status, "failed")
        self.assertIn("auth failed", result.response)

    def test_resend_provider_sends_http_request(self) -> None:
        cfg = Settings(
            email_provider="resend",
            resend_api_key="re_test_123",
            resend_from_email="notifications@jajarent.com",
        )
        provider = EmailProviderFactory.create(cfg)
        self.assertIsInstance(provider, ResendEmailProvider)

        mock_resp = MagicMock()
        mock_resp.read.return_value = b'{"id":"email_abc123"}'
        mock_cm = MagicMock()
        mock_cm.__enter__.return_value = mock_resp
        mock_cm.__exit__.return_value = False

        with patch(
            "app.services.notifications.resend_provider.urllib.request.urlopen",
            return_value=mock_cm,
        ) as urlopen_mock:
            result = provider.send("buyer@example.com", "Offer", "Your offer was received.")

        self.assertEqual(result.channel, "email_resend")
        self.assertEqual(result.status, "sent")
        self.assertIn("email_abc123", result.response)
        req = urlopen_mock.call_args.args[0]
        self.assertEqual(req.full_url, "https://api.resend.com/emails")
        self.assertEqual(req.get_header("Authorization"), "Bearer re_test_123")

    def test_notify_user_dispatches_via_factory_background_thread(self) -> None:
        cfg = Settings(
            email_provider="auto",
            smtp_host="mail.jajarent.com",
            smtp_port=465,
            smtp_username="notifications@jajarent.com",
            smtp_password="secret",
            smtp_use_ssl=True,
        )
        tmp_dir = tempfile.TemporaryDirectory()
        db_path = Path(tmp_dir.name) / "notif_test.db"
        engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
        try:
            SQLModel.metadata.create_all(engine)
            with Session(engine) as session:
                user = User(
                    id="user_test_1",
                    email="buyer@example.com",
                    name="Test Buyer",
                    password_hash="hash",
                    role="customer",
                )
                session.add(user)
                session.commit()

                with (
                    patch("app.services.notifications.dispatcher.get_settings", return_value=cfg),
                    patch("app.services.notifications.dispatcher._spawn_background") as spawn_mock,
                ):
                    notifications.notify_user(
                        session,
                        user=user,
                        category="system",
                        title="Welcome",
                        body="Hello from JajaRent",
                        send_push=False,
                        send_email=True,
                    )
                    session.commit()

                spawn_mock.assert_called_once()
                logs = session.exec(select(NotificationDeliveryLog)).all()
                email_logs = [row for row in logs if row.channel == "email_smtp"]
                self.assertEqual(len(email_logs), 1)
                self.assertEqual(email_logs[0].recipient, "buyer@example.com")
                self.assertEqual(email_logs[0].status, "queued")
        finally:
            engine.dispose()
            tmp_dir.cleanup()


if __name__ == "__main__":
    unittest.main()
