from datetime import datetime
from typing import Optional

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
    # submitted | accepted | payment_pending_verification | completed | declined | cancelled
    status: str = Field(default="submitted", index=True)
    marked_paid_by_id: Optional[str] = Field(default=None, foreign_key="user.id")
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
    notes: str = ""
    closed_at: datetime = Field(default_factory=datetime.utcnow)


class Inspection(SQLModel, table=True):
    id: str = Field(primary_key=True)
    property_id: str = Field(foreign_key="property.id", index=True)
    customer_id: str = Field(foreign_key="user.id", index=True)
    host_id: str = Field(foreign_key="user.id", index=True)
    scheduled_at: datetime
    mode: str = Field(default="in_person")  # in_person | video_call
    # requested | confirmed | completed | cancelled | no_show | rebooked
    status: str = Field(default="requested", index=True)
    notes: str = ""
    cancelled_by_role: Optional[str] = None  # agent | landlord | customer | admin
    cancellation_reason: str = ""
    notice_minutes: Optional[int] = None
    is_no_show: bool = Field(default=False)
    priority_rebook_eligible: bool = Field(default=False)
    priority_rebook_of_id: Optional[str] = Field(default=None, index=True)
    follow_up_prompted: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)
