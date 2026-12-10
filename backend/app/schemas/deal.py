from datetime import datetime
from typing import Literal, Optional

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
    created_at: datetime
    updated_at: datetime
    property: Optional[PropertyTiny] = None
    customer: Optional[UserSummary] = None
    landlord: Optional[UserSummary] = None
    agent: Optional[UserSummary] = None

    @field_serializer("created_at", "updated_at")
    def _ser_dt(self, dt: datetime) -> Optional[str]:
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
    notes: str = Field(default="", max_length=2000)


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
    status: Literal["confirmed", "completed", "cancelled"]
    notes: Optional[str] = Field(default=None, max_length=1000)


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
    cancelled_by_role: Optional[str] = None
    cancellation_reason: str = ""
    notice_minutes: Optional[int] = None
    is_no_show: bool = False
    priority_rebook_eligible: bool = False
    priority_rebook_of_id: Optional[str] = None
    follow_up_prompted: bool = False
    created_at: datetime
    property: Optional[PropertyTiny] = None
    customer: Optional[UserSummary] = None
    host: Optional[UserSummary] = None

    @field_serializer("scheduled_at", "created_at")
    def _ser_dt(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)
