"""Phone number parsing/validation backed by Google's libphonenumber (``phonenumbers``)."""

import phonenumbers

DEFAULT_REGION = "NG"


def normalize_phone(raw: str, default_region: str = DEFAULT_REGION) -> str:
    """Return ``raw`` as an E.164 string (e.g. ``+2348031234567``), or ``""`` when blank.

    Numbers without a ``+country code`` prefix are read as ``default_region`` numbers,
    so a local ``0803 123 4567`` still works. Raises ``ValueError`` for invalid numbers.
    """
    value = (raw or "").strip()
    if not value:
        return ""
    try:
        parsed = phonenumbers.parse(value, None if value.startswith("+") else default_region)
    except phonenumbers.NumberParseException as exc:
        raise ValueError("Enter a valid phone number") from exc
    if not phonenumbers.is_valid_number(parsed):
        raise ValueError("Enter a valid phone number for the selected country")
    return phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
