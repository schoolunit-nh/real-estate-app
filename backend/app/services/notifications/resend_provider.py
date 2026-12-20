import json
import urllib.error
import urllib.request

from ...config import Settings
from .base import DeliveryResult, EmailProvider

RESEND_ENDPOINT = "https://api.resend.com/emails"


class ResendEmailProvider(EmailProvider):
    """Send transactional email via the Resend HTTP API."""

    provider_key = "resend"
    channel = "email_resend"
    display_name = "Resend"
    is_live = True

    def __init__(self, settings: Settings, sender: str, endpoint: str = RESEND_ENDPOINT) -> None:
        self.api_key = (settings.resend_api_key or "").strip()
        self.sender = sender
        self.endpoint = endpoint

    def send(self, to_email: str, subject: str, body: str) -> DeliveryResult:
        if not self.api_key:
            return DeliveryResult(
                channel=self.channel,
                status="simulated",
                response="REALESTATE_RESEND_API_KEY not configured; email logged only.",
            )
        if not to_email:
            return DeliveryResult(
                channel=self.channel,
                status="skipped_unconfigured",
                response="Recipient has no email address.",
            )

        payload = json.dumps(
            {
                "from": self.sender,
                "to": [to_email],
                "subject": subject,
                "text": body,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            self.endpoint,
            data=payload,
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                resp_body = resp.read().decode("utf-8", errors="ignore")
                return DeliveryResult(
                    channel=self.channel,
                    status="sent",
                    response=resp_body[:400],
                )
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="ignore")
            return DeliveryResult(
                channel=self.channel,
                status="failed",
                response=f"HTTP {exc.code}: {err_body[:300]}",
            )
        except Exception as exc:
            return DeliveryResult(
                channel=self.channel,
                status="failed",
                response=str(exc)[:300],
            )
