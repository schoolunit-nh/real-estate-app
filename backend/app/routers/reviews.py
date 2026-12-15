from datetime import datetime, timedelta
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import field_serializer
from sqlmodel import Field, Session, SQLModel, select

from ..database import get_session
from ..models.deal import Inspection, Offer, Transaction
from ..models.ops import OpsReviewCase
from ..models.property import Property
from ..models.review import Review, ReviewDispute, ReviewPromptState
from ..models.user import User
from ..rbac import get_current_user, require_permission
from ..schemas.auth import UserPublicProfile, UserSummary
from ..schemas.deal import PropertyTiny
from ..security import format_utc_iso, new_id, to_utc_naive, utc_now
from ..services.hydrators import (
    load_properties_map,
    load_users_map,
    to_property_tiny,
    to_user_public_profile,
    to_user_summary,
)
from ..services.notifications import notify_user
from ..services.review_moderation import (
    ALLOWED_REVIEW_TAGS_MAP,
    CONSTRUCTIVE_REVIEW_TAGS_MAP,
    POSITIVE_REVIEW_TAGS_MAP,
    auto_check_review,
    evaluate_agent_rating_trend,
    resolve_dispute_record,
)

router = APIRouter(prefix="/api/reviews", tags=["reviews"])


class ReviewCreate(SQLModel):
    property_id: str
    rating: int = Field(ge=1, le=5)
    tags: List[str] = Field(default_factory=list, max_length=6)
    comment: str = Field(min_length=1, max_length=2000)
    prompt_id: Optional[str] = None


class ReviewPublicRead(SQLModel):
    id: str
    property_id: str
    agent_id: str
    customer_id: str
    rating: int
    tags: List[str] = []
    comment: str
    created_at: datetime
    customer: Optional[UserPublicProfile] = None
    agent: Optional[UserPublicProfile] = None
    property: Optional[PropertyTiny] = None

    @field_serializer("created_at")
    def _ser_created_at(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)


class ReviewPublicSummaryResponse(SQLModel):
    average_rating: Optional[float] = None
    total_reviews: int = 0
    reviews: List[ReviewPublicRead] = []


class ReviewRead(SQLModel):
    id: str
    property_id: str
    agent_id: str
    customer_id: str
    rating: int
    tags: List[str] = []
    comment: str
    moderation_status: str
    auto_flag_reason: Optional[str] = None
    moderation_notes: str = ""
    created_at: datetime
    customer: Optional[UserSummary] = None
    agent: Optional[UserSummary] = None
    property: Optional[PropertyTiny] = None
    has_open_dispute: bool = False
    dispute_status: Optional[str] = None

    @field_serializer("created_at")
    def _ser_created_at(self, dt: datetime) -> Optional[str]:
        return format_utc_iso(dt)


class ReviewPromptRead(SQLModel):
    id: str
    property_id: str
    agent_id: str
    inspection_id: Optional[str] = None
    transaction_id: Optional[str] = None
    trigger_type: str
    dismiss_count: int
    property: Optional[PropertyTiny] = None
    agent: Optional[UserPublicProfile] = None


class ReviewModerateRequest(SQLModel):
    decision: Literal["publish", "hold", "remove"]
    notes: str = Field(default="", max_length=1000)


class ReviewDisputeCreate(SQLModel):
    reason: str = Field(min_length=1, max_length=1000)


class ReviewDisputeRead(SQLModel):
    id: str
    review_id: str
    agent_id: str
    reason: str
    status: str
    resolution_notes: str
    created_at: datetime
    resolved_at: Optional[datetime] = None


class ReviewDisputeResolveRequest(SQLModel):
    decision: Literal["keep", "remove"]
    notes: str = Field(default="", max_length=1000)


def _hydrate_public_reviews(session: Session, rows: List[Review]) -> List[ReviewPublicRead]:
    if not rows:
        return []
    uid_set = set()
    for r in rows:
        uid_set.update([r.customer_id, r.agent_id])
    users = load_users_map(session, uid_set)
    props = load_properties_map(session, [r.property_id for r in rows])
    return [
        ReviewPublicRead(
            id=r.id,
            property_id=r.property_id,
            agent_id=r.agent_id,
            customer_id=r.customer_id,
            rating=r.rating,
            tags=r.tags or [],
            comment=r.comment,
            created_at=r.created_at,
            customer=to_user_public_profile(users.get(r.customer_id)),
            agent=to_user_public_profile(users.get(r.agent_id)),
            property=to_property_tiny(props.get(r.property_id)),
        )
        for r in rows
    ]


def _hydrate_reviews(session: Session, rows: List[Review]) -> List[ReviewRead]:
    if not rows:
        return []
    uid_set = set()
    for r in rows:
        uid_set.update([r.customer_id, r.agent_id])
    users = load_users_map(session, uid_set)
    props = load_properties_map(session, [r.property_id for r in rows])
    review_ids = [r.id for r in rows]
    disputes = session.exec(
        select(ReviewDispute)
        .where(ReviewDispute.review_id.in_(review_ids))
        .order_by(ReviewDispute.created_at.desc())
    ).all()
    open_disputes = {d.review_id for d in disputes if d.status == "open"}
    latest_dispute_status = {}
    for d in disputes:
        if d.review_id not in latest_dispute_status:
            latest_dispute_status[d.review_id] = d.status
    return [
        ReviewRead(
            id=r.id,
            property_id=r.property_id,
            agent_id=r.agent_id,
            customer_id=r.customer_id,
            rating=r.rating,
            tags=r.tags or [],
            comment=r.comment,
            moderation_status=r.moderation_status,
            auto_flag_reason=r.auto_flag_reason,
            moderation_notes=r.moderation_notes,
            created_at=r.created_at,
            customer=to_user_summary(users.get(r.customer_id)),
            agent=to_user_summary(users.get(r.agent_id)),
            property=to_property_tiny(props.get(r.property_id)),
            has_open_dispute=(r.id in open_disputes),
            dispute_status=latest_dispute_status.get(r.id),
        )
        for r in rows
    ]


@router.get("/pending-prompts", response_model=List[ReviewPromptRead])
def list_pending_review_prompts(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Returns pending prompts respecting 'remind once, never nag' (dismiss_count < 2)."""
    now = utc_now()
    rows = session.exec(
        select(ReviewPromptState)
        .where(
            ReviewPromptState.user_id == user.id,
            ReviewPromptState.completed_at == None,  # noqa: E711
            ReviewPromptState.dismiss_count < 2,
        )
        .order_by(ReviewPromptState.created_at.desc())
    ).all()
    eligible = [
        r for r in rows if r.remind_after is None or r.remind_after <= now
    ]
    if not eligible:
        return []
    props = load_properties_map(session, [r.property_id for r in eligible])
    users = load_users_map(session, [r.agent_id for r in eligible])
    return [
        ReviewPromptRead(
            id=r.id,
            property_id=r.property_id,
            agent_id=r.agent_id,
            inspection_id=r.inspection_id,
            transaction_id=r.transaction_id,
            trigger_type=r.trigger_type,
            dismiss_count=r.dismiss_count,
            property=to_property_tiny(props.get(r.property_id)),
            agent=to_user_public_profile(users.get(r.agent_id)),
        )
        for r in eligible
    ]


@router.post("/prompts/{prompt_id}/dismiss")
def dismiss_review_prompt(
    prompt_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """First dismiss schedules one gentle reminder; second dismiss permanently silences (never nag)."""
    prompt = session.get(ReviewPromptState, prompt_id)
    if not prompt or prompt.user_id != user.id:
        raise HTTPException(status_code=404, detail="Review prompt not found")

    prompt.dismiss_count += 1
    if prompt.dismiss_count == 1:
        prompt.remind_after = utc_now() + timedelta(days=2)
        message = "No problem - we'll remind you once more in a couple of days."
    else:
        prompt.remind_after = None
        message = "Got it - we won't ask about this viewing again."
    session.add(prompt)
    session.commit()
    return {"dismiss_count": prompt.dismiss_count, "message": message}


class ReviewEligibilityRead(SQLModel):
    eligible: bool
    reason: str
    already_reviewed: bool = False
    can_confirm_viewing_id: Optional[str] = None


@router.get("/property/{property_id}/eligibility", response_model=ReviewEligibilityRead)
def check_review_eligibility(
    property_id: str,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    if user.id in {prop.created_by_id, prop.agent_id, prop.landlord_id}:
        return ReviewEligibilityRead(eligible=False, reason="You cannot review your own listing.")

    existing = session.exec(
        select(Review).where(Review.property_id == prop.id, Review.customer_id == user.id)
    ).all()
    if any(r.moderation_status in {"pending_moderation", "published"} for r in existing):
        return ReviewEligibilityRead(
            eligible=False,
            already_reviewed=True,
            reason="You have already submitted a review for this property.",
        )

    completed_viewing = session.exec(
        select(Inspection).where(
            Inspection.property_id == prop.id,
            Inspection.customer_id == user.id,
            Inspection.status == "completed",
        )
    ).first()
    closed_deal = session.exec(
        select(Transaction).where(
            Transaction.property_id == prop.id,
            Transaction.buyer_id == user.id,
        )
    ).first()
    completed_offer = session.exec(
        select(Offer).where(
            Offer.property_id == prop.id,
            Offer.customer_id == user.id,
            Offer.status == "completed",
        )
    ).first()
    if completed_viewing or closed_deal or completed_offer:
        return ReviewEligibilityRead(eligible=True, reason="Eligible to leave a verified review.")

    now = utc_now()
    past_viewing = session.exec(
        select(Inspection)
        .where(
            Inspection.property_id == prop.id,
            Inspection.customer_id == user.id,
            Inspection.status.in_(["confirmed", "paid"]),
            Inspection.scheduled_at <= now,
        )
        .order_by(Inspection.scheduled_at.desc())
    ).first()
    if past_viewing:
        return ReviewEligibilityRead(
            eligible=True,
            can_confirm_viewing_id=past_viewing.id,
            reason="Your viewing time has passed. Confirm attendance and leave your review.",
        )

    return ReviewEligibilityRead(
        eligible=False,
        reason="Reviews open once you complete a viewing or close a deal on this property.",
    )


@router.post("", response_model=ReviewRead, status_code=201)
def create_review(
    payload: ReviewCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    prop = session.get(Property, payload.property_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    clean_comment = payload.comment.strip()
    if not clean_comment:
        raise HTTPException(status_code=422, detail="Review comment cannot be empty")

    canonical_tags: List[str] = []
    allowed_for_rating = POSITIVE_REVIEW_TAGS_MAP if payload.rating >= 4 else CONSTRUCTIVE_REVIEW_TAGS_MAP
    for raw_tag in payload.tags:
        key = raw_tag.strip().lower()
        if not key:
            continue
        if key not in ALLOWED_REVIEW_TAGS_MAP:
            raise HTTPException(status_code=422, detail=f"Unsupported review tag: {raw_tag}")
        if key not in allowed_for_rating:
            raise HTTPException(
                status_code=422,
                detail=f"Tag '{ALLOWED_REVIEW_TAGS_MAP[key]}' does not match a {payload.rating}-star rating.",
            )
        canonical = allowed_for_rating[key]
        if canonical not in canonical_tags:
            canonical_tags.append(canonical)

    prompt: Optional[ReviewPromptState] = None
    if payload.prompt_id:
        prompt = session.get(ReviewPromptState, payload.prompt_id)
        if not prompt or prompt.user_id != user.id or prompt.property_id != prop.id:
            raise HTTPException(status_code=404, detail="Review prompt not found")

    completed_viewing: Optional[Inspection] = None
    closed_deal: Optional[Transaction] = None
    completed_offer: Optional[Offer] = None
    now = utc_now()

    if prompt and prompt.inspection_id:
        cand = session.get(Inspection, prompt.inspection_id)
        if cand and cand.customer_id == user.id and cand.property_id == prop.id and cand.status == "completed":
            completed_viewing = cand
    if prompt and prompt.transaction_id:
        cand_txn = session.get(Transaction, prompt.transaction_id)
        if cand_txn and cand_txn.buyer_id == user.id and cand_txn.property_id == prop.id:
            closed_deal = cand_txn

    if not completed_viewing:
        completed_viewing = session.exec(
            select(Inspection)
            .where(
                Inspection.property_id == prop.id,
                Inspection.customer_id == user.id,
                Inspection.status == "completed",
            )
            .order_by(Inspection.scheduled_at.desc())
        ).first()
    if not completed_viewing:
        past_confirmed = session.exec(
            select(Inspection)
            .where(
                Inspection.property_id == prop.id,
                Inspection.customer_id == user.id,
                Inspection.status.in_(["confirmed", "paid"]),
                Inspection.scheduled_at <= now,
            )
            .order_by(Inspection.scheduled_at.desc())
        ).first()
        if past_confirmed and to_utc_naive(past_confirmed.scheduled_at) <= now:
            past_confirmed.status = "completed"
            past_confirmed.customer_confirmed_at = now
            past_confirmed.updated_at = now
            session.add(past_confirmed)
            completed_viewing = past_confirmed

    if not closed_deal:
        closed_deal = session.exec(
            select(Transaction)
            .where(
                Transaction.property_id == prop.id,
                Transaction.buyer_id == user.id,
            )
            .order_by(Transaction.closed_at.desc())
        ).first()
    if not closed_deal:
        completed_offer = session.exec(
            select(Offer)
            .where(
                Offer.property_id == prop.id,
                Offer.customer_id == user.id,
                Offer.status == "completed",
            )
            .order_by(Offer.updated_at.desc())
        ).first()

    if not completed_viewing and not closed_deal and not completed_offer:
        raise HTTPException(
            status_code=403,
            detail="Only customers with a viewing or closed deal on this property can leave a review.",
        )

    agent_id = (
        (prompt.agent_id if prompt else None)
        or (completed_viewing.host_id if completed_viewing else None)
        or (closed_deal.agent_id if closed_deal else None)
        or prop.agent_id
        or prop.landlord_id
        or prop.created_by_id
    )

    if agent_id == user.id:
        raise HTTPException(status_code=403, detail="You cannot review your own listing or viewing")

    existing_reviews = session.exec(
        select(Review).where(
            Review.property_id == prop.id,
            Review.customer_id == user.id,
        )
    ).all()
    if any(r.moderation_status in {"pending_moderation", "published"} for r in existing_reviews):
        raise HTTPException(
            status_code=409,
            detail="You have already submitted a review for this property.",
        )
    if sum(1 for r in existing_reviews if r.moderation_status in {"held", "removed"}) >= 3:
        raise HTTPException(
            status_code=409,
            detail="Maximum review retry attempts reached for this property.",
        )

    passed, flag_reason = auto_check_review(clean_comment, payload.rating, canonical_tags)
    status = "pending_moderation" if passed else "held"

    review = Review(
        id=new_id(),
        property_id=prop.id,
        agent_id=agent_id,
        customer_id=user.id,
        inspection_id=completed_viewing.id if completed_viewing else None,
        transaction_id=closed_deal.id if closed_deal else None,
        rating=payload.rating,
        tags=canonical_tags[:6],
        comment=clean_comment,
        moderation_status=status,
        auto_flag_reason=flag_reason,
    )
    session.add(review)

    now = utc_now()
    if prompt:
        prompt.completed_at = now
        session.add(prompt)
    else:
        prompts = session.exec(
            select(ReviewPromptState).where(
                ReviewPromptState.user_id == user.id,
                ReviewPromptState.property_id == prop.id,
                ReviewPromptState.completed_at == None,  # noqa: E711
            )
        ).all()
        for p in prompts:
            p.completed_at = now
            session.add(p)

    if status == "held":
        notify_user(
            session,
            user=user,
            category="review_prompt",
            title="Your review was held by moderation",
            body=f"We held your review for {prop.title}: {flag_reason}",
            target_route="/account",
            send_push=True,
            send_email=False,
            metadata={"review_id": review.id},
        )

    session.commit()
    session.refresh(review)
    return _hydrate_reviews(session, [review])[0]


@router.get("/mine", response_model=List[ReviewRead])
def list_my_reviews(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(Review)
        .where(Review.customer_id == user.id)
        .order_by(Review.created_at.desc())
    ).all()
    return _hydrate_reviews(session, rows)


@router.get("/my-agent-reviews", response_model=List[ReviewRead])
def list_my_agent_reviews(
    user: User = Depends(require_permission("dashboard.uploader")),
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(Review)
        .where(
            Review.agent_id == user.id,
            Review.moderation_status == "published",
        )
        .order_by(Review.created_at.desc())
    ).all()
    return _hydrate_reviews(session, rows)


@router.get("/property/{property_id}", response_model=ReviewPublicSummaryResponse)
def list_property_reviews(
    property_id: str,
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(Review)
        .where(
            Review.property_id == property_id,
            Review.moderation_status == "published",
        )
        .order_by(Review.created_at.desc())
    ).all()
    avg = round(sum(r.rating for r in rows) / len(rows), 2) if rows else None
    return ReviewPublicSummaryResponse(
        average_rating=avg,
        total_reviews=len(rows),
        reviews=_hydrate_public_reviews(session, rows),
    )


@router.get("/agent/{agent_id}", response_model=ReviewPublicSummaryResponse)
def list_agent_reviews(
    agent_id: str,
    session: Session = Depends(get_session),
):
    rows = session.exec(
        select(Review)
        .where(
            Review.agent_id == agent_id,
            Review.moderation_status == "published",
        )
        .order_by(Review.created_at.desc())
    ).all()
    avg = round(sum(r.rating for r in rows) / len(rows), 2) if rows else None
    return ReviewPublicSummaryResponse(
        average_rating=avg,
        total_reviews=len(rows),
        reviews=_hydrate_public_reviews(session, rows),
    )


@router.get("/admin/queue", response_model=List[ReviewRead])
def list_moderation_queue(
    status: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    stmt = select(Review)
    if status:
        stmt = stmt.where(Review.moderation_status == status)
    else:
        stmt = stmt.where(Review.moderation_status.in_(["pending_moderation", "held"]))
    stmt = stmt.order_by(Review.created_at.asc()).offset(offset).limit(limit)
    return _hydrate_reviews(session, session.exec(stmt).all())


@router.post("/{review_id}/moderate", response_model=ReviewRead)
def moderate_review(
    review_id: str,
    payload: ReviewModerateRequest,
    admin: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    review = session.get(Review, review_id)
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")

    now = utc_now()
    status_map = {"publish": "published", "hold": "held", "remove": "removed"}
    review.moderation_status = status_map[payload.decision]
    review.moderation_notes = payload.notes.strip()
    review.moderated_by_id = admin.id
    review.moderated_at = now
    review.updated_at = now
    session.add(review)
    session.flush()

    customer = session.get(User, review.customer_id)
    if payload.decision == "publish":
        evaluate_agent_rating_trend(session, review.agent_id)
        if customer:
            notify_user(
                session,
                user=customer,
                category="review_prompt",
                title="Your verified review is now published",
                body="Thank you for helping other buyers and tenants make informed decisions.",
                target_route="/account",
                send_push=False,
                send_email=False,
            )
    else:
        if payload.decision == "remove":
            evaluate_agent_rating_trend(session, review.agent_id)
        if customer:
            notify_user(
                session,
                user=customer,
                category="review_prompt",
                title="Update on your review submission",
                body=payload.notes.strip() or "Your review could not be published under our moderation guidelines.",
                target_route="/account",
                send_push=True,
                send_email=False,
            )

    session.commit()
    session.refresh(review)
    return _hydrate_reviews(session, [review])[0]


@router.post("/{review_id}/dispute", response_model=ReviewDisputeRead, status_code=201)
def dispute_review(
    review_id: str,
    payload: ReviewDisputeCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    review = session.get(Review, review_id)
    if not review or review.moderation_status != "published":
        raise HTTPException(status_code=404, detail="Published review not found")
    if user.role != "admin" and review.agent_id != user.id:
        raise HTTPException(status_code=403, detail="Only the reviewed agent can dispute this review")
    clean_reason = payload.reason.strip()
    if not clean_reason:
        raise HTTPException(status_code=400, detail="Please provide a reason for disputing this review")

    existing_dispute = session.exec(
        select(ReviewDispute).where(
            ReviewDispute.review_id == review.id,
            ReviewDispute.status.in_(["open", "kept"]),
        )
    ).first()
    if existing_dispute:
        raise HTTPException(
            status_code=409,
            detail="A dispute for this review is already open or has already been upheld by Ops",
        )

    dispute = ReviewDispute(
        id=new_id(),
        review_id=review.id,
        agent_id=review.agent_id,
        reason=clean_reason,
        status="open",
    )
    session.add(dispute)
    session.add(
        OpsReviewCase(
            id=new_id(),
            agent_id=review.agent_id,
            trigger_type="review_dispute",
            status="open",
            related_entity_id=dispute.id,
            summary=f"Agent disputed a {review.rating}-star review: {clean_reason}",
        )
    )
    session.commit()
    session.refresh(dispute)
    return ReviewDisputeRead.model_validate(dispute)


@router.post("/disputes/{dispute_id}/resolve", response_model=ReviewDisputeRead)
def resolve_review_dispute(
    dispute_id: str,
    payload: ReviewDisputeResolveRequest,
    admin: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    dispute = session.get(ReviewDispute, dispute_id)
    if not dispute:
        raise HTTPException(status_code=404, detail="Dispute not found")
    resolve_dispute_record(
        session,
        admin=admin,
        dispute=dispute,
        decision=payload.decision,
        notes=payload.notes,
    )
    session.commit()
    session.refresh(dispute)
    return ReviewDisputeRead.model_validate(dispute)
