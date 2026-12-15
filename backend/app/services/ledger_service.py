from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from ..models.deal import Offer, Transaction
from ..models.property import Property
from ..models.user import User
from ..schemas.deal import TransactionConfirmOfferRequest, TransactionDirectCreate
from ..security import new_id, utc_now
from .notifications import notify_user
from .review_moderation import create_review_prompt_if_needed


def _generate_reference(session: Session) -> str:
    year = utc_now().year
    for _ in range(5):
        tail = new_id()[-8:].upper()
        ref = f"TXN-{year}-{tail}"
        if not session.exec(select(Transaction.id).where(Transaction.reference_code == ref)).first():
            return ref
    return f"TXN-{year}-{new_id().upper()}"


def _closed_property_status(deal_type: str) -> str:
    return "sold" if deal_type == "purchase" else "rented"


def _decline_competing_offers(session: Session, prop_id: str, winning_offer_id: str | None, now) -> None:
    stmt = select(Offer).where(
        Offer.property_id == prop_id,
        Offer.status.in_(["submitted", "countered", "accepted", "payment_pending_verification"]),
    )
    if winning_offer_id:
        stmt = stmt.where(Offer.id != winning_offer_id)
    for other in session.exec(stmt).all():
        other.status = "declined"
        other.updated_at = now
        session.add(other)


def _post_close_hooks(session: Session, txn: Transaction, prop: Property, buyer: User | None) -> None:
    agent_or_host = txn.agent_id or txn.landlord_id or prop.created_by_id
    if buyer and agent_or_host and buyer.id != agent_or_host:
        create_review_prompt_if_needed(
            session,
            user_id=buyer.id,
            property_id=prop.id,
            agent_id=agent_or_host,
            trigger_type="after_closing",
            transaction_id=txn.id,
        )
    if buyer:
        notify_user(
            session,
            user=buyer,
            category="transaction",
            title="Deal finalized - official receipt ready",
            body=f"Your transaction {txn.reference_code} for {prop.title} is now verified in the Buyer Ledger.",
            target_route="/account",
            send_push=True,
            send_email=True,
            metadata={"transaction_id": txn.id, "property_id": prop.id},
        )
    for uid in {txn.agent_id, txn.landlord_id}:
        if not uid:
            continue
        partner = session.get(User, uid)
        if partner and partner.id != buyer.id if buyer else partner:
            notify_user(
                session,
                user=partner,
                category="transaction",
                title="Deal finalized into Buyer Ledger",
                body=f"Admin verified transaction {txn.reference_code} for {prop.title}.",
                target_route="/studio/deals",
                send_push=True,
                send_email=False,
                metadata={"transaction_id": txn.id, "property_id": prop.id},
            )


def confirm_offer_to_transaction(
    session: Session,
    admin: User,
    offer: Offer,
    payload: TransactionConfirmOfferRequest,
) -> Transaction:
    if offer.status == "completed":
        raise HTTPException(status_code=400, detail="Offer has already been finalized")
    if offer.status in {"declined", "cancelled"}:
        raise HTTPException(status_code=400, detail="Declined or cancelled offers cannot be finalized")
    if session.exec(select(Transaction.id).where(Transaction.offer_id == offer.id)).first():
        raise HTTPException(status_code=400, detail="Offer has already been finalized")

    prop = session.get(Property, offer.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail=f"Property in '{prop.status}' status cannot be finalized")

    default_agency = offer.agency_fee_ngn if offer.agency_fee_ngn > 0 else prop.agency_fee_ngn
    default_legal = offer.legal_fee_ngn if offer.legal_fee_ngn > 0 else prop.legal_fee_ngn
    default_caution = offer.caution_fee_ngn if offer.caution_fee_ngn > 0 else prop.caution_fee_ngn
    default_service = offer.service_charge_ngn if offer.service_charge_ngn > 0 else prop.service_charge_ngn

    agency_fee = max(payload.agency_fee_ngn if payload.agency_fee_ngn is not None else default_agency, 0)
    legal_fee = max(payload.legal_fee_ngn if payload.legal_fee_ngn is not None else default_legal, 0)
    caution_fee = max(payload.caution_fee_ngn if payload.caution_fee_ngn is not None else default_caution, 0)
    service_charge = max(payload.service_charge_ngn if payload.service_charge_ngn is not None else default_service, 0)
    base_amount = max(offer.offered_amount_ngn, 0)
    total_paid = base_amount + agency_fee + legal_fee + caution_fee + service_charge
    now = utc_now()

    txn = Transaction(
        id=new_id(),
        reference_code=_generate_reference(session),
        property_id=prop.id,
        offer_id=offer.id,
        buyer_id=offer.customer_id,
        landlord_id=prop.landlord_id,
        agent_id=prop.agent_id,
        confirmed_by_admin_id=admin.id,
        transaction_type=offer.deal_type,
        base_amount_ngn=base_amount,
        agency_fee_ngn=agency_fee,
        legal_fee_ngn=legal_fee,
        caution_fee_ngn=caution_fee,
        service_charge_ngn=service_charge,
        total_paid_ngn=total_paid,
        payment_method=payload.payment_method,
        payment_reference=payload.payment_reference or offer.payment_reference_note or "VERIFIED-OFFLINE",
        proof_url=offer.proof_url,
        notes=payload.notes or offer.message,
        closed_at=now,
    )
    offer.status = "completed"
    offer.updated_at = now
    prop.status = _closed_property_status(offer.deal_type)
    prop.updated_at = now

    session.add(txn)
    session.add(offer)
    session.add(prop)
    _decline_competing_offers(session, prop.id, offer.id, now)

    try:
        session.flush()
        buyer = session.get(User, offer.customer_id)
        _post_close_hooks(session, txn, prop, buyer)
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(status_code=409, detail="Transaction already finalized for this offer") from exc
    session.refresh(txn)
    return txn


def create_direct_transaction(
    session: Session,
    admin: User,
    payload: TransactionDirectCreate,
) -> Transaction:
    prop = session.get(Property, payload.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    if prop.status not in {"published", "reserved"}:
        raise HTTPException(status_code=400, detail=f"Property in '{prop.status}' status cannot be closed")
    buyer = session.get(User, payload.buyer_id)
    if not buyer or not buyer.is_active:
        raise HTTPException(status_code=404, detail="Buyer / customer not found")

    landlord_id = payload.landlord_id or prop.landlord_id
    agent_id = payload.agent_id or prop.agent_id
    if landlord_id:
        ll = session.get(User, landlord_id)
        if not ll or ll.role != "landlord":
            raise HTTPException(status_code=400, detail="Selected landlord is invalid")
    if agent_id:
        ag = session.get(User, agent_id)
        if not ag or ag.role != "agent":
            raise HTTPException(status_code=400, detail="Selected agent is invalid")

    total_paid = (
        max(payload.base_amount_ngn, 0)
        + max(payload.agency_fee_ngn, 0)
        + max(payload.legal_fee_ngn, 0)
        + max(payload.caution_fee_ngn, 0)
        + max(payload.service_charge_ngn, 0)
    )
    now = utc_now()

    txn = Transaction(
        id=new_id(),
        reference_code=_generate_reference(session),
        property_id=prop.id,
        offer_id=None,
        buyer_id=buyer.id,
        landlord_id=landlord_id,
        agent_id=agent_id,
        confirmed_by_admin_id=admin.id,
        transaction_type=payload.transaction_type,
        base_amount_ngn=max(payload.base_amount_ngn, 0),
        agency_fee_ngn=max(payload.agency_fee_ngn, 0),
        legal_fee_ngn=max(payload.legal_fee_ngn, 0),
        caution_fee_ngn=max(payload.caution_fee_ngn, 0),
        service_charge_ngn=max(payload.service_charge_ngn, 0),
        total_paid_ngn=total_paid,
        payment_method=payload.payment_method,
        payment_reference=payload.payment_reference or "DIRECT-ADMIN-LOG",
        proof_url=payload.proof_url,
        notes=payload.notes,
        closed_at=payload.closed_at or now,
    )
    prop.status = _closed_property_status(payload.transaction_type)
    prop.updated_at = now

    session.add(txn)
    session.add(prop)
    _decline_competing_offers(session, prop.id, None, now)
    session.flush()
    _post_close_hooks(session, txn, prop, buyer)

    session.commit()
    session.refresh(txn)
    return txn
