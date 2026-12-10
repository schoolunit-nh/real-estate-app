from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Session, or_, select

from ..database import get_session
from ..models.deal import Offer, Transaction
from ..models.user import User
from ..rbac import require_permission
from ..schemas.deal import (
    TransactionConfirmOfferRequest,
    TransactionDirectCreate,
    TransactionRead,
)
from ..services.hydrators import hydrate_transactions
from ..services.ledger_service import confirm_offer_to_transaction, create_direct_transaction

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


@router.get("", response_model=List[TransactionRead])
def list_all_transactions(
    transaction_type: Optional[str] = None,
    buyer_id: Optional[str] = None,
    agent_id: Optional[str] = None,
    landlord_id: Optional[str] = None,
    property_id: Optional[str] = None,
    payment_method: Optional[str] = None,
    q: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_permission("transactions.view_all")),
    session: Session = Depends(get_session),
):
    """Admin 'Who Bought What' Buyer & Tenant Ledger."""
    stmt = select(Transaction)
    if transaction_type:
        stmt = stmt.where(Transaction.transaction_type == transaction_type)
    if buyer_id:
        stmt = stmt.where(Transaction.buyer_id == buyer_id)
    if agent_id:
        stmt = stmt.where(Transaction.agent_id == agent_id)
    if landlord_id:
        stmt = stmt.where(Transaction.landlord_id == landlord_id)
    if property_id:
        stmt = stmt.where(Transaction.property_id == property_id)
    if payment_method:
        stmt = stmt.where(Transaction.payment_method == payment_method)

    stmt = stmt.order_by(Transaction.closed_at.desc())
    if not q:
        stmt = stmt.offset(offset).limit(limit)
    items = hydrate_transactions(session, session.exec(stmt).all())

    if q:
        needle = q.strip().lower()
        items = [
            t
            for t in items
            if needle in t.reference_code.lower()
            or needle in t.payment_reference.lower()
            or (t.buyer and needle in t.buyer.name.lower())
            or (t.buyer and needle in t.buyer.email.lower())
            or (t.property and needle in t.property.title.lower())
            or (t.property and needle in t.property.area.lower())
        ][offset : offset + limit]
    return items


@router.get("/mine", response_model=List[TransactionRead])
def list_my_transactions(
    user: User = Depends(require_permission("transactions.view_own")),
    session: Session = Depends(get_session),
):
    stmt = (
        select(Transaction)
        .where(
            or_(
                Transaction.buyer_id == user.id,
                Transaction.landlord_id == user.id,
                Transaction.agent_id == user.id,
            )
        )
        .order_by(Transaction.closed_at.desc())
    )
    return hydrate_transactions(session, session.exec(stmt).all())


@router.post("/confirm-offer/{offer_id}", response_model=TransactionRead, status_code=201)
def confirm_offer(
    offer_id: str,
    payload: TransactionConfirmOfferRequest,
    admin: User = Depends(require_permission("transactions.finalize")),
    session: Session = Depends(get_session),
):
    offer = session.get(Offer, offer_id)
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    txn = confirm_offer_to_transaction(session, admin, offer, payload)
    return hydrate_transactions(session, [txn])[0]


@router.post("", response_model=TransactionRead, status_code=201)
def record_direct_transaction(
    payload: TransactionDirectCreate,
    admin: User = Depends(require_permission("transactions.create_offline")),
    session: Session = Depends(get_session),
):
    txn = create_direct_transaction(session, admin, payload)
    return hydrate_transactions(session, [txn])[0]
