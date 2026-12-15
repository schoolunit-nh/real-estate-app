from datetime import datetime
from typing import Any, Dict, Literal, Optional

from pydantic import field_serializer
from sqlmodel import Field, SQLModel

from ..security import format_utc_iso
from .auth import UserSummary


class PropertyTiny(SQLModel):
    id: str
    slug: str
    title: str
    listing_type: str
    property_type: str
    state: str
    city: str
    area: str
    price_ngn: int
    inspection_fee_ngn: int = 0
    inspection_mode: str = "optional"
    status: str
    cover_image: Optional[str] = None
    cover_thumbnail: Optional[str] = None


class OfferCreate(SQLModel):
    property_id: str
    deal_type: Literal["purchase", "rental", "shortlet"] = "purchase"
    offered_amount_ngn: int = Field(gt=0)
    message: str = Field(default="", max_length=2000)


class OfferStatusUpdate(SQLModel):
    status: Literal["accepted", "declined", "cancelled", "payment_pending_verification"]
    payment_reference_note: Optional[str] = Field(default=None, max_length=500)
    proof_url: Optional[str] = Field(default=None, max_length=1000)


class OfferCounterRequest(SQLModel):
    counter_amount_ngn: int = Field(gt=0)
    message: str = Field(default="", max_length=2000)


class OfferProofRevisionRequest(SQLModel):
    notes: str = Field(min_length=1, max_length=1000)


class OfferRead(SQLModel):
    id: str
    property_id: str
    customer_id: str
    deal_type: str
    offered_amount_ngn: int
    agency_fee_ngn: int = 0
    legal_fee_ngn: int = 0
    caution_fee_ngn: int = 0
    service_charge_ngn: int = 0
    message: str
    payment_reference_note: str
    proof_url: Optional[str] = None
    status: str
    marked_paid_by_id: Optional[str] = None
    counter_amount_ngn: Optional[int] = None
    counter_by_id: Optional[str] = None
    counter_message: str = ""
    counter_at: Optional[datetime] = None
    partner_confirmed_receipt: bool = False
    partner_confirmed_receipt_at: Optional[datetime] = None
    proof_revision_note: str = ""
    created_at: datetime
    updated_at: datetime
    property: Optional[PropertyTiny] = None
    customer: Optional[UserSummary] = None
    landlord: Optional[UserSummary] = None
    agent: Optional[UserSummary] = None

    @field_serializer("counter_at", "partner_confirmed_receipt_at", "created_at", "updated_at")
    def _ser_dt(self, dt: Optional[datetime]) -> Optional[str]:
        return format_utc_iso(dt)


class TransactionConfirmOfferRequest(SQLModel):
    payment_method: Literal["bank_transfer", "escrow", "cheque", "cash_receipt"] = "bank_transfer"
    payment_reference: str = Field(default="", max_length=200)
    agency_fee_ngn: Optional[int] = Field(default=None, ge=0)
    legal_fee_ngn: Optional[int] = Field(default=None, ge=0)
    caution_fee_ngn: Optional[int] = Field(default=None, ge=0)
    service_charge_ngn: Optional[int] = Field(default=None, ge=0)
    notes: str = Field(default="", max_length=2000)


class TransactionDirectCreate(SQLModel):
    property_id: str
    buyer_id: str
    landlord_id: Optional[str] = None
    agent_id: Optional[str] = None
    transaction_type: Literal["purchase", "rental", "shortlet"] = "purchase"
    base_amount_ngn: int = Field(gt=0)
    agency_fee_ngn: int = Field(default=0, ge=0)
    legal_fee_ngn: int = Field(default=0, ge=0)
    caution_fee_ngn: int = Field(default=0, ge=0)
    service_charge_ngn: int = Field(default=0, ge=0)
    payment_method: Literal["bank_transfer", "escrow", "cheque", "cash_receipt"] = "bank_transfer"
    payment_reference: str = Field(default="", max_length=200)
    proof_url: Optional[str] = Field(default=None, max_length=1000)
    notes: str = Field(default="", max_length=2000)
    closed_at: Optional[datetime] = None


class TransactionRead(SQLModel):
    id: str
    reference_code: str
    property_id: str
    offer_id: Optional[str] = None
    buyer_id: str
    landlord_id: Optional[str] = None
    agent_id: Optional[str] = None
    confirmed_by_admin_id: str
    transaction_type: str
    base_amount_ngn: int
    agency_fee_ngn: int
    legal_fee_ngn: int
    caution_fee_ngn: int
    service_charge_ngn: int
    total_paid_ngn: int
    payment_method: str
    payment_reference: str
    proof_url: Optional[str] = None
    notes: str
    closed_at: datetime
    property: Optional[PropertyTiny] = None
    buyer: Optional[UserSummary] = None
    landlord: Optional[UserSummary] = None
    agent: Optional[UserSummary] = None
    confirmed_by_admin: Optional[UserSummary] = None

    @field_serializer("closed_at")
    def _ser_closed_at(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)


class InspectionCreate(SQLModel):
    property_id: str
    scheduled_at: datetime
    mode: Literal["in_person", "video_call"] = "in_person"
    notes: str = Field(default="", max_length=1000)


class InspectionUpdate(SQLModel):
    status: Literal["accepted", "confirmed", "completed", "cancelled"]
    notes: Optional[str] = Field(default=None, max_length=1000)


class InspectionAcceptRequest(SQLModel):
    notes: Optional[str] = Field(default=None, max_length=1000)


class InspectionDeclineRequest(SQLModel):
    reason: str = Field(default="", max_length=1000)


class InspectionProposeTimeRequest(SQLModel):
    scheduled_at: datetime
    note: str = Field(default="", max_length=1000)


class BookingPaymentInitRequest(SQLModel):
    callback_url: Optional[str] = Field(default=None, max_length=1000)


class BookingPaymentInitResponse(SQLModel):
    booking_id: str
    payment_id: str
    reference: str
    amount_ngn: int
    currency: str = "NGN"
    authorization_url: str
    payment_deadline: Optional[datetime] = None

    @field_serializer("payment_deadline")
    def _ser_dl(self, dt: Optional[datetime]) -> Optional[str]:
        return format_utc_iso(dt)


class PaymentSummaryRead(SQLModel):
    id: str
    provider: str
    purpose: str
    reference: str
    provider_transaction_id: Optional[str] = None
    amount_ngn: int
    currency: str
    status: str
    channel: Optional[str] = None
    gateway_response: str = ""
    authorization_url: Optional[str] = None
    verified_at: Optional[datetime] = None
    paid_at: Optional[datetime] = None
    reconciliation_status: str = "none"
    reconciliation_reason: str = ""
    reconciled_at: Optional[datetime] = None
    reconciliation_notes: str = ""
    created_at: datetime

    @field_serializer("verified_at", "paid_at", "reconciled_at", "created_at")
    def _ser_dt(self, dt: Optional[datetime]) -> Optional[str]:
        return format_utc_iso(dt)


class ReconciliationPaymentRead(PaymentSummaryRead):
    booking_id: Optional[str] = None
    property_id: Optional[str] = None
    payer_id: str
    property: Optional[PropertyTiny] = None
    payer: Optional[UserSummary] = None
    booking_status: Optional[str] = None
    booking_scheduled_at: Optional[datetime] = None
    booking_payment_deadline: Optional[datetime] = None

    @field_serializer("booking_scheduled_at", "booking_payment_deadline")
    def _ser_bk_dt(self, dt: Optional[datetime]) -> Optional[str]:
        return format_utc_iso(dt)


class ReconcilePaymentRequest(SQLModel):
    action: Literal["refund_marked", "honor_booking", "dismiss"]
    notes: str = Field(default="", max_length=1000)


class InspectionCancelOrNoShowRequest(SQLModel):
    reason: str = Field(min_length=1, max_length=1000)
    is_no_show: bool = False
    no_show_party: Optional[Literal["host", "customer"]] = None


class PrioritySlotOption(SQLModel):
    host_id: str
    host_name: str
    agency_name: Optional[str] = None
    is_same_agent: bool
    scheduled_at: datetime

    @field_serializer("scheduled_at")
    def _ser_sched(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)


class PriorityRebookRequest(SQLModel):
    host_id: str
    scheduled_at: datetime
    mode: Literal["in_person", "video_call"] = "in_person"
    notes: str = Field(default="", max_length=1000)


class InspectionRead(SQLModel):
    id: str
    property_id: str
    customer_id: str
    host_id: str
    scheduled_at: datetime
    mode: str
    status: str
    notes: str
    proposed_scheduled_at: Optional[datetime] = None
    proposed_by_role: Optional[str] = None
    proposal_note: str = ""
    customer_confirmed_at: Optional[datetime] = None
    host_confirmed_at: Optional[datetime] = None
    response_deadline: Optional[datetime] = None
    accepted_at: Optional[datetime] = None
    payment_deadline: Optional[datetime] = None
    paid_at: Optional[datetime] = None
    expired_at: Optional[datetime] = None
    expired_reason: Optional[str] = None
    declined_at: Optional[datetime] = None
    decline_reason: str = ""
    inspection_fee_ngn: int = 0
    platform_fee_ngn: int = 0
    total_fee_ngn: int = 0
    fee_currency: str = "NGN"
    fee_snapshot_json: Dict[str, Any] = {}
    payment_id: Optional[str] = None
    payment_reference: Optional[str] = None
    needs_reconciliation: bool = False
    cancelled_by_role: Optional[str] = None
    cancellation_reason: str = ""
    notice_minutes: Optional[int] = None
    is_no_show: bool = False
    priority_rebook_eligible: bool = False
    priority_rebook_of_id: Optional[str] = None
    follow_up_prompted: bool = False
    created_at: datetime
    updated_at: datetime
    property: Optional[PropertyTiny] = None
    customer: Optional[UserSummary] = None
    host: Optional[UserSummary] = None
    payment: Optional[PaymentSummaryRead] = None

    @field_serializer(
        "scheduled_at",
        "proposed_scheduled_at",
        "customer_confirmed_at",
        "host_confirmed_at",
        "response_deadline",
        "accepted_at",
        "payment_deadline",
        "paid_at",
        "expired_at",
        "declined_at",
        "created_at",
        "updated_at",
    )
    def _ser_dt(self, dt: Optional[datetime]) -> Optional[str]:
        return format_utc_iso(dt)
