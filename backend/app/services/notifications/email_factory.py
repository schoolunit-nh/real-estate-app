from typing import Optional

from ...config import Settings, get_settings
from .base import EmailProvider
from .fallback_providers import DisabledEmailProvider, SimulatedEmailProvider
from .resend_provider import ResendEmailProvider
from .smtp_provider import CPanelSmtpEmailProvider


def resolve_email_provider(settings: Optional[Settings] = None) -> str:
    """Resolve active transactional email backend: smtp | resend | none | simulated."""
    cfg = settings or get_settings()
    configured = (cfg.email_provider or "auto").strip().lower()
    smtp_ready = bool((cfg.smtp_host or "").strip())
    resend_ready = bool((cfg.resend_api_key or "").strip())

    if configured == "none":
        return "none"
    if configured == "smtp":
        return "smtp" if smtp_ready else "simulated"
    if configured == "resend":
        return "resend" if resend_ready else "simulated"
    if smtp_ready:
        return "smtp"
    if resend_ready:
        return "resend"
    return "simulated"


def resolve_email_from(settings: Optional[Settings] = None, provider: Optional[str] = None) -> str:
    """Resolve the sender address for outbound transactional emails."""
    cfg = settings or get_settings()
    explicit = (cfg.email_from or "").strip()
    if explicit:
        return explicit
    active = provider or resolve_email_provider(cfg)
    if active == "smtp" and (cfg.smtp_username or "").strip():
        return cfg.smtp_username.strip()
    return cfg.resend_from_email


class EmailProviderFactory:
    """Factory creating the active EmailProvider implementation from Settings."""

    @classmethod
    def create(cls, settings: Optional[Settings] = None) -> EmailProvider:
        cfg = settings or get_settings()
        provider_key = resolve_email_provider(cfg)
        sender = resolve_email_from(cfg, provider_key)

        if provider_key == "smtp":
            return CPanelSmtpEmailProvider(cfg, sender=sender)
        if provider_key == "resend":
            return ResendEmailProvider(cfg, sender=sender)
        if provider_key == "none":
            return DisabledEmailProvider()
        return SimulatedEmailProvider()


def get_email_provider(settings: Optional[Settings] = None) -> EmailProvider:
    """Convenience helper wrapping EmailProviderFactory.create."""
    return EmailProviderFactory.create(settings)
