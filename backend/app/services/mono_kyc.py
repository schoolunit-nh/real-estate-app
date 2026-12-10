from abc import ABC, abstractmethod
from dataclasses import dataclass
import json
from typing import Optional
import urllib.error
import urllib.request

from ..config import get_settings


@dataclass
class IdentityCheckResult:
    verified: bool
    source: str  # mono | manual_fallback
    provider_reference: Optional[str] = None
    error_reason: Optional[str] = None


class IdentityVerificationProvider(ABC):
    """Abstract identity verification provider interface."""

    @abstractmethod
    def verify_identity(
        self,
        *,
        id_type: str,
        id_number: str,
        full_name: str,
        user_id: str,
    ) -> IdentityCheckResult:
        raise NotImplementedError


class MonoIdentityProvider(IdentityVerificationProvider):
    """Mono identity verification integration with automatic manual-review fallback."""

    def __init__(
        self,
        secret_key: Optional[str] = None,
        base_url: Optional[str] = None,
    ) -> None:
        settings = get_settings()
        self.secret_key = (secret_key if secret_key is not None else settings.mono_secret_key) or ""
        self.base_url = (base_url or settings.mono_base_url).rstrip("/")

    def verify_identity(
        self,
        *,
        id_type: str,
        id_number: str,
        full_name: str,
        user_id: str,
    ) -> IdentityCheckResult:
        key = self.secret_key.strip()
        if not key:
            return IdentityCheckResult(
                verified=False,
                source="manual_fallback",
                error_reason="Mono identity verification is not configured; queued for manual admin review.",
            )

        endpoint_map = {
            "nin": "/v3/lookup/nin",
            "bvn": "/v3/lookup/bvn",
            "drivers_license": "/v3/lookup/driver_license",
            "passport": "/v3/lookup/passport",
            "cac": "/v3/lookup/cac",
        }
        path = endpoint_map.get(id_type)
        if not path:
            return IdentityCheckResult(
                verified=False,
                source="manual_fallback",
                error_reason=f"Unsupported automated lookup type '{id_type}'; queued for manual review.",
            )

        payload = json.dumps(
            {
                "number": id_number,
                "name": full_name,
                "reference": f"jjr-kyc-{user_id}",
            }
        ).encode("utf-8")

        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=payload,
            method="POST",
            headers={
                "mono-sec-key": key,
                "Content-Type": "application/json",
                "User-Agent": "JajaRent.com/2.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            return IdentityCheckResult(
                verified=False,
                source="manual_fallback",
                error_reason=f"Mono lookup returned HTTP {exc.code}; queued for manual review.",
            )
        except Exception as exc:
            return IdentityCheckResult(
                verified=False,
                source="manual_fallback",
                error_reason=f"Mono lookup unavailable ({exc}); queued for manual review.",
            )

        status_str = str(body.get("status", "")).lower()
        data = body.get("data") or {}
        if status_str in {"successful", "success", "verified"} or body.get("verified") is True:
            return IdentityCheckResult(
                verified=True,
                source="mono",
                provider_reference=str(data.get("id") or data.get("reference") or f"mono-{user_id}"),
            )

        return IdentityCheckResult(
            verified=False,
            source="manual_fallback",
            error_reason=str(body.get("message") or "Mono could not confirm identity automatically."),
        )

