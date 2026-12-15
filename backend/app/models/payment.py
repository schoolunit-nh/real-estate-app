from datetime import datetime
from typing import Any, Dict, Optional

from sqlalchemy import Column, JSON
from sqlmodel import Field, SQLModel


class Payment(SQLModel, table=True):
    """Normalized Paystack payment record linked by reference/FK from bookings or promotions."""

    id: str = Field(primary_key=True)
    provider: str = Field(default="paystack", index=True)
    # inspection_booking | listing_promotion
    purpose: str = Field(default="inspection_booking", index=True)
    reference: str = Field(unique=True, index=True)
    provider_transaction_id: Optional[str] = Field(default=None, unique=True, index=True)

    # Indexed plain reference to Inspection.id (avoids circular FK with Inspection.payment_id)
    booking_id: Optional[str] = Field(default=None, index=True)
    property_id: Optional[str] = Field(default=None, foreign_key="property.id", index=True)
    payer_id: str = Field(foreign_key="user.id", index=True)

    amount_ngn: int
    amount_kobo: int
    currency: str = Field(default="NGN")
    authorization_url: Optional[str] = None
    access_code: Optional[str] = None

    # initialized | succeeded | failed | abandoned | paid_late | refunded
    status: str = Field(default="initialized", index=True)
    channel: Optional[str] = None
    gateway_response: str = Field(default="")

    verified_at: Optional[datetime] = None
    paid_at: Optional[datetime] = None
    # Non-null once the domain transition & notifications have been applied (idempotency guard).
    transition_applied_at: Optional[datetime] = None

    # none | flagged | resolved_refunded | resolved_honored | resolved_dismissed
    reconciliation_status: str = Field(default="none", index=True)
    reconciliation_reason: str = Field(default="")
    reconciled_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
    reconciled_at: Optional[datetime] = None
    reconciliation_notes: str = Field(default="")

    metadata_json: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    provider_payload_json: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))

    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class PaystackWebhookEvent(SQLModel, table=True):
    """Idempotency ledger for incoming Paystack webhook events."""

    id: str = Field(primary_key=True)
    provider: str = Field(default="paystack")
    event_type: str = Field(index=True)
    provider_event_id: Optional[str] = Field(default=None, index=True)
    reference: str = Field(default="", index=True)
    dedupe_key: str = Field(unique=True, index=True)
    payment_id: Optional[str] = Field(default=None, foreign_key="payment.id", index=True)

    # received | processed | duplicate | ignored | flagged_reconciliation | error
    processing_status: str = Field(default="received", index=True)
    processing_note: str = Field(default="")
    payload_json: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))

    received_at: datetime = Field(default_factory=datetime.utcnow)
    processed_at: Optional[datetime] = None
