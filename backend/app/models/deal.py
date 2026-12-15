from datetime import datetime
from typing import Any, Dict, Optional

from sqlalchemy import Column, JSON
from sqlmodel import Field, SQLModel


class Offer(SQLModel, table=True):
    id: str = Field(primary_key=True)
    property_id: str = Field(foreign_key="property.id", index=True)
    customer_id: str = Field(foreign_key="user.id", index=True)
    deal_type: str = Field(default="purchase")  # purchase | rental | shortlet
    offered_amount_ngn: int
    agency_fee_ngn: int = Field(default=0)
    legal_fee_ngn: int = Field(default=0)
    caution_fee_ngn: int = Field(default=0)
    service_charge_ngn: int = Field(default=0)
    message: str = ""
    payment_reference_note: str = ""
    proof_url: Optional[str] = None
    # submitted | countered | accepted | payment_pending_verification | completed | declined | cancelled
    status: str = Field(default="submitted", index=True)
    marked_paid_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
    counter_amount_ngn: Optional[int] = None
    counter_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
    counter_message: str = ""
    counter_at: Optional[datetime] = None
    partner_confirmed_receipt: bool = Field(default=False)
    partner_confirmed_receipt_at: Optional[datetime] = None
    proof_revision_note: str = ""
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class Transaction(SQLModel, table=True):
    """Immutable Admin Buyer & Rental Ledger ('who bought what')."""

    id: str = Field(primary_key=True)
    reference_code: str = Field(index=True, unique=True)
    property_id: str = Field(foreign_key="property.id", index=True)
    offer_id: Optional[str] = Field(default=None, foreign_key="offer.id", unique=True)
    buyer_id: str = Field(foreign_key="user.id", index=True)
    landlord_id: Optional[str] = Field(default=None, foreign_key="user.id")
    agent_id: Optional[str] = Field(default=None, foreign_key="user.id")
    confirmed_by_admin_id: str = Field(foreign_key="user.id")

    transaction_type: str = Field(default="purchase", index=True)  # purchase | rental | shortlet
    base_amount_ngn: int
    agency_fee_ngn: int = Field(default=0)
    legal_fee_ngn: int = Field(default=0)
    caution_fee_ngn: int = Field(default=0)
    service_charge_ngn: int = Field(default=0)
    total_paid_ngn: int

    payment_method: str = Field(default="bank_transfer")  # bank_transfer | escrow | cheque | cash_receipt
    payment_reference: str = ""
    proof_url: Optional[str] = None
    notes: str = ""
    closed_at: datetime = Field(default_factory=datetime.utcnow)


class Inspection(SQLModel, table=True):
    id: str = Field(primary_key=True)
    property_id: str = Field(foreign_key="property.id", index=True)
    customer_id: str = Field(foreign_key="user.id", index=True)
    host_id: str = Field(foreign_key="user.id", index=True)
    scheduled_at: datetime
    mode: str = Field(default="in_person")  # in_person | video_call
    # pending_advertiser | reschedule_proposed | expired | declined | awaiting_payment | payment_failed | paid | confirmed | completed | cancelled | no_show | rebooked
    status: str = Field(default="pending_advertiser", index=True)
    notes: str = ""
    proposed_scheduled_at: Optional[datetime] = None
    proposed_by_role: Optional[str] = None
    proposal_note: str = ""
    customer_confirmed_at: Optional[datetime] = None
    host_confirmed_at: Optional[datetime] = None

    # Deadlines & lifecycle timestamps
    response_deadline: Optional[datetime] = Field(default=None, index=True)
    accepted_at: Optional[datetime] = Field(default=None)
    payment_deadline: Optional[datetime] = Field(default=None, index=True)
    paid_at: Optional[datetime] = Field(default=None)
    expired_at: Optional[datetime] = Field(default=None)
    expired_reason: Optional[str] = Field(default=None)  # advertiser_timeout | payment_timeout
    declined_at: Optional[datetime] = Field(default=None)
    decline_reason: str = Field(default="")

    # Immutable fee snapshot captured at booking request time
    inspection_fee_ngn: int = Field(default=0)
    platform_fee_ngn: int = Field(default=0)
    total_fee_ngn: int = Field(default=0)
    fee_currency: str = Field(default="NGN")
    fee_snapshot_json: Dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))

    # Normalized payment reference (not an embedded mutable object)
    payment_id: Optional[str] = Field(default=None, foreign_key="payment.id", index=True)
    payment_reference: Optional[str] = Field(default=None, index=True)
    needs_reconciliation: bool = Field(default=False, index=True)

    cancelled_by_role: Optional[str] = None  # agent | landlord | customer | admin
    cancellation_reason: str = ""
    notice_minutes: Optional[int] = None
    is_no_show: bool = Field(default=False)
    priority_rebook_eligible: bool = Field(default=False)
    priority_rebook_of_id: Optional[str] = Field(default=None, index=True)
    follow_up_prompted: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
