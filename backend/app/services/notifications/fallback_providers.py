from .base import DeliveryResult, EmailProvider


class SimulatedEmailProvider(EmailProvider):
    """Fallback provider used when neither SMTP nor Resend is configured."""

    provider_key = "simulated"
    channel = "email_resend"
    display_name = "Simulated Log Only"
    is_live = False

    def send(self, to_email: str, subject: str, body: str) -> DeliveryResult:
        return DeliveryResult(
            channel=self.channel,
            status="simulated",
            response="Neither SMTP nor Resend is configured; email logged only.",
        )


class DisabledEmailProvider(EmailProvider):
    """No-op provider used when REALESTATE_EMAIL_PROVIDER=none."""

    provider_key = "none"
    channel = "email_smtp"
    display_name = "Disabled"
    is_live = False

    def send(self, to_email: str, subject: str, body: str) -> DeliveryResult:
        return DeliveryResult(
            channel=self.channel,
            status="skipped_unconfigured",
            response="Email delivery disabled (REALESTATE_EMAIL_PROVIDER=none).",
        )
