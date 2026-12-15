from typing import Dict, Optional, Tuple


FEE_DEFAULT_MODES: Dict[str, str] = {
    "agency_fee": "percent",
    "legal_fee": "percent",
    "caution_fee": "fixed",
    "service_charge": "fixed",
}


def resolve_fee_spec(
    *,
    base_price_ngn: int,
    requested_mode: Optional[str],
    requested_pct: Optional[float],
    requested_ngn: int,
    default_mode: str,
) -> Tuple[str, Optional[float], int]:
    """Normalize a fee specification into ``(mode, pct, resolved_ngn)``.

    Backward-compatible: if a caller passes a fixed NGN amount without a
    percentage, preserve that amount in ``fixed`` mode instead of zeroing it.
    """
    base = max(int(base_price_ngn or 0), 0)
    amount = max(int(requested_ngn or 0), 0)
    if requested_pct is not None:
        pct = max(float(requested_pct), 0.0)
        mode = requested_mode if requested_mode in {"percent", "fixed"} else "percent"
        if mode == "percent":
            return "percent", pct, round(base * pct / 100.0)
        return "fixed", None, amount

    if requested_mode == "percent" and amount == 0:
        return "percent", 0.0, 0
    if requested_mode == "fixed":
        return "fixed", None, amount
    if amount > 0:
        return "fixed", None, amount
    return default_mode, (0.0 if default_mode == "percent" else None), 0


def resolve_fee_amount(
    base_price_ngn: int,
    mode: Optional[str],
    pct: Optional[float],
    fixed_ngn: int,
) -> int:
    """Compute a fee amount for an arbitrary base price (e.g. a bargained offer)."""
    base = max(int(base_price_ngn or 0), 0)
    if mode == "percent" and pct is not None and pct >= 0:
        return round(base * float(pct) / 100.0)
    return max(int(fixed_ngn or 0), 0)


def compute_property_fees(prop, base_price_ngn: Optional[int] = None) -> Dict[str, int]:
    """Compute all 4 upfront deal fees for a property at ``base_price_ngn``."""
    base = max(int(base_price_ngn if base_price_ngn is not None else prop.price_ngn), 0)
    return {
        "agency_fee_ngn": resolve_fee_amount(
            base,
            getattr(prop, "agency_fee_mode", "fixed"),
            getattr(prop, "agency_fee_pct", None),
            getattr(prop, "agency_fee_ngn", 0),
        ),
        "legal_fee_ngn": resolve_fee_amount(
            base,
            getattr(prop, "legal_fee_mode", "fixed"),
            getattr(prop, "legal_fee_pct", None),
            getattr(prop, "legal_fee_ngn", 0),
        ),
        "caution_fee_ngn": resolve_fee_amount(
            base,
            getattr(prop, "caution_fee_mode", "fixed"),
            getattr(prop, "caution_fee_pct", None),
            getattr(prop, "caution_fee_ngn", 0),
        ),
        "service_charge_ngn": resolve_fee_amount(
            base,
            getattr(prop, "service_charge_mode", "fixed"),
            getattr(prop, "service_charge_pct", None),
            getattr(prop, "service_charge_ngn", 0),
        ),
    }
