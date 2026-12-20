from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass(frozen=True)
class DeliveryResult:
    """Normalized outcome returned by every notification provider."""

    channel: str
    status: str  # sent | failed | simulated | skipped_unconfigured
    response: str


class EmailProvider(ABC):
    """Abstract contract for transactional email providers."""

    provider_key: str
    channel: str
    display_name: str
    is_live: bool = True

    @abstractmethod
    def send(self, to_email: str, subject: str, body: str) -> DeliveryResult:
        """Deliver a single plain-text transactional email."""

    def queued_message(self) -> str:
        return f"Queued email delivery via {self.display_name}."
