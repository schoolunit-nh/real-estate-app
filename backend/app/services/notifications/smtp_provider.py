from email.message import EmailMessage
import smtplib
import ssl

from ...config import Settings
from .base import DeliveryResult, EmailProvider


class CPanelSmtpEmailProvider(EmailProvider):
    """Send transactional email via cPanel (or any standard) SMTP server."""

    provider_key = "smtp"
    channel = "email_smtp"
    display_name = "cPanel / SMTP"
    is_live = True

    def __init__(self, settings: Settings, sender: str) -> None:
        self.host = (settings.smtp_host or "").strip()
        self.port = int(settings.smtp_port or 465)
        self.username = (settings.smtp_username or "").strip()
        self.password = settings.smtp_password or ""
        self.use_ssl = bool(settings.smtp_use_ssl)
        self.use_tls = bool(settings.smtp_use_tls)
        self.timeout = int(settings.smtp_timeout_seconds or 10)
        self.sender = sender

    def send(self, to_email: str, subject: str, body: str) -> DeliveryResult:
        if not self.host:
            return DeliveryResult(
                channel=self.channel,
                status="simulated",
                response="REALESTATE_SMTP_HOST not configured; email logged only.",
            )
        if not to_email:
            return DeliveryResult(
                channel=self.channel,
                status="skipped_unconfigured",
                response="Recipient has no email address.",
            )

        msg = EmailMessage()
        msg["From"] = self.sender
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body)

        try:
            ctx = ssl.create_default_context()
            if self.use_ssl:
                with smtplib.SMTP_SSL(self.host, self.port, timeout=self.timeout, context=ctx) as server:
                    if self.username:
                        server.login(self.username, self.password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(self.host, self.port, timeout=self.timeout) as server:
                    if self.use_tls:
                        server.ehlo()
                        server.starttls(context=ctx)
                        server.ehlo()
                    if self.username:
                        server.login(self.username, self.password)
                    server.send_message(msg)
            return DeliveryResult(
                channel=self.channel,
                status="sent",
                response=f"SMTP accepted by {self.host}:{self.port}",
            )
        except Exception as exc:
            return DeliveryResult(
                channel=self.channel,
                status="failed",
                response=str(exc)[:300],
            )
