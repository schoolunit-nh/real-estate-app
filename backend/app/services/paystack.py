import hashlib
import hmac
import json
from typing import Any, Dict, Optional
import urllib.error
import urllib.request

from fastapi import HTTPException

from ..config import get_settings

SALE_PROMOTION_TIERS: Dict[str, Dict[str, Any]] = {
    "featured_sale": {
        "label": "Featured Sale",
        "amount_ngn": 25000,
        "duration_days": 30,
        "description": "Priority placement in search results and Featured badge for 30 days.",
    },
    "premium_sale": {
        "label": "Premium Sale",
        "amount_ngn": 50000,
        "duration_days": 60,
        "description": "Top homepage & search placement, Featured badge, and boosted visibility for 60 days.",
    },
}


class PaystackNotConfiguredError(HTTPException):
    def __init__(self) -> None:
        super().__init__(
            status_code=503,
            detail=(
                "Paystack is not configured on this server. "
                "Set REALESTATE_PAYSTACK_SECRET_KEY in backend/.env to enable paid Featured and Premium sale promotions."
            ),
        )


class PaystackService:
    """Paystack HTTP client for sale listing promotions (no demo bypass)."""

    BASE_URL = "https://api.paystack.co"

    def __init__(self, secret_key: Optional[str] = None) -> None:
        settings = get_settings()
        self.secret_key = (secret_key if secret_key is not None else settings.paystack_secret_key) or ""
        self.callback_url = settings.paystack_callback_url

    def ensure_configured(self) -> str:
        key = self.secret_key.strip()
        if not key:
            raise PaystackNotConfiguredError()
        return key

    def _request(
        self,
        method: str,
        path: str,
        payload: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        key = self.ensure_configured()
        url = f"{self.BASE_URL}{path}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Authorization": f"Bearer {key}",
                "Content-Type": "application/json",
                "User-Agent": "JajaRent.com/2.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="ignore")
            detail = f"Paystack request failed ({exc.code})"
            try:
                parsed = json.loads(err_body)
                if parsed.get("message"):
                    detail = f"Paystack error: {parsed['message']}"
            except Exception:
                pass
            raise HTTPException(status_code=502, detail=detail) from exc
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Unable to reach Paystack: {exc}") from exc

        if not body.get("status"):
            raise HTTPException(
                status_code=502,
                detail=f"Paystack rejected transaction: {body.get('message', 'Unknown error')}",
            )
        return body.get("data") or {}

    def initialize_transaction(
        self,
        *,
        email: str,
        amount_ngn: int,
        reference: str,
        callback_url: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "email": email,
            "amount": int(amount_ngn) * 100,  # Paystack expects kobo
            "currency": "NGN",
            "reference": reference,
            "metadata": metadata or {},
        }
        resolved_cb = callback_url or self.callback_url
        if resolved_cb:
            payload["callback_url"] = resolved_cb
        return self._request("POST", "/transaction/initialize", payload)

    def verify_transaction(self, reference: str) -> Dict[str, Any]:
        return self._request("GET", f"/transaction/verify/{reference}")

    def verify_webhook_signature(self, raw_body: bytes, signature: Optional[str]) -> bool:
        key = self.ensure_configured()
        if not signature:
            return False
        expected = hmac.new(key.encode("utf-8"), raw_body, hashlib.sha512).hexdigest()
        return hmac.compare_digest(expected, signature)

