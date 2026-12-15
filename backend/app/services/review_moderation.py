import re
from typing import List, Optional, Tuple

from fastapi import HTTPException
from sqlmodel import Session, select

from ..models.ops import OpsReviewCase, OpsSettings
from ..models.review import Review, ReviewDispute, ReviewPromptState
from ..models.user import User
from ..security import new_id, utc_now
from .notifications import notify_user

POSITIVE_REVIEW_TAGS: List[str] = [
    "Punctual",
    "Accurate listing",
    "Clear pricing",
    "Knowledgeable agent",
    "Smooth viewing",
    "Responsive",
]
CONSTRUCTIVE_REVIEW_TAGS: List[str] = [
    "Late or no-show",
    "Listing inaccurate",
    "Unclear fees",
    "Slow response",
    "Rushed viewing",
    "Misleading photos",
]
ALLOWED_REVIEW_TAGS: List[str] = POSITIVE_REVIEW_TAGS + CONSTRUCTIVE_REVIEW_TAGS
POSITIVE_REVIEW_TAGS_MAP = {t.lower(): t for t in POSITIVE_REVIEW_TAGS}
CONSTRUCTIVE_REVIEW_TAGS_MAP = {t.lower(): t for t in CONSTRUCTIVE_REVIEW_TAGS}
ALLOWED_REVIEW_TAGS_MAP = {t.lower(): t for t in ALLOWED_REVIEW_TAGS}

ABUSIVE_PATTERN = re.compile(
    r"\b(?:scammers?|fraud(?:ster)?s?|thie(?:f|ves)|idiots?|stupid|bastards?|fuck\w*|shit\w*|bitch\w*)\b",
    re.IGNORECASE,
)
URL_PATTERN = re.compile(
    r"(https?://|www\.|wa\.me/|t\.me/|bit\.ly/|\b[a-z0-9-]+\.(?:com|ng|net|org|io|co)\b)",
    re.IGNORECASE,
)
EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_PATTERN = re.compile(
    r"(?:\+?234[\s\-.]?[789][01]\d[\s\-.]?\d{3}[\s\-.]?\d{4}|"
    r"\b0[789][01]\d[\s\-.]?\d{3}[\s\-.]?\d{4}\b|"
    r"\+\d{1,3}[\s\-.]?\(?\d{2,4}\)?[\s\-.]?\d{3,4}[\s\-.]?\d{3,4})"
)


def auto_check_review(
    comment: str,
    rating: int,
    tags: Optional[List[str]] = None,
) -> Tuple[bool, Optional[str]]:
    """Automated first-pass moderation check across comment and tags before human Ops review."""
    text = (comment or "").strip()
    combined = " ".join([text, *(tags or [])]).strip()
    lower = text.lower()

    if ABUSIVE_PATTERN.search(combined):
        return (False, "Contains abusive or defamatory language that violates community guidelines.")

    if URL_PATTERN.search(combined):
        return (False, "External links or promotional URLs are not permitted in reviews.")

    if EMAIL_PATTERN.search(combined) or PHONE_PATTERN.search(combined):
        return (False, "Please remove personal phone numbers or email addresses from your review.")

    if len(text) >= 12 and len(set(lower.replace(" ", ""))) <= 3:
        return (False, "Review text appears to be repetitive spam.")

    words = re.findall(r"\w+", lower)
    if len(words) >= 4 and len(set(words)) == 1:
        return (False, "Review text appears to be repetitive spam.")

    if rating < 1 or rating > 5:
        return (False, "Rating must be between 1 and 5 stars.")

    return (True, None)


def create_review_prompt_if_needed(
    session: Session,
    *,
    user_id: str,
    property_id: str,
    agent_id: str,
    trigger_type: str,
    inspection_id: Optional[str] = None,
    transaction_id: Optional[str] = None,
) -> ReviewPromptState:
    stmt = select(ReviewPromptState).where(
        ReviewPromptState.user_id == user_id,
        ReviewPromptState.property_id == property_id,
        ReviewPromptState.trigger_type == trigger_type,
    )
    if inspection_id:
        stmt = stmt.where(ReviewPromptState.inspection_id == inspection_id)
    if transaction_id:
        stmt = stmt.where(ReviewPromptState.transaction_id == transaction_id)
    existing = session.exec(stmt).first()
    if existing:
        return existing

    prompt = ReviewPromptState(
        id=new_id(),
        user_id=user_id,
        property_id=property_id,
        agent_id=agent_id,
        inspection_id=inspection_id,
        transaction_id=transaction_id,
        trigger_type=trigger_type,
    )
    session.add(prompt)
    return prompt


def evaluate_agent_rating_trend(session: Session, agent_id: str) -> Optional[OpsReviewCase]:
    cfg = session.get(OpsSettings, "default")
    min_reviews = cfg.low_rating_min_reviews if cfg else 3
    threshold = cfg.low_rating_threshold if cfg else 3.2

    published = session.exec(
        select(Review).where(
            Review.agent_id == agent_id,
            Review.moderation_status == "published",
        )
    ).all()

    existing = session.exec(
        select(OpsReviewCase).where(
            OpsReviewCase.agent_id == agent_id,
            OpsReviewCase.trigger_type == "low_rating_trend",
            OpsReviewCase.status == "open",
        )
    ).first()

    avg = (sum(r.rating for r in published) / len(published)) if published else None
    if len(published) < min_reviews or (avg is not None and avg > threshold):
        if existing:
            existing.status = "resolved"
            existing.outcome = "dismissed"
            existing.resolution_notes = "Resolved automatically after published review average recovered."
            existing.resolved_at = utc_now()
            session.add(existing)
        return None

    assert avg is not None
    summary = f"Agent average rating dropped to {avg:.2f}/5 across {len(published)} verified reviews (threshold: {threshold:.1f})."
    if existing:
        existing.summary = summary
        session.add(existing)
        return existing

    case = OpsReviewCase(
        id=new_id(),
        agent_id=agent_id,
        trigger_type="low_rating_trend",
        status="open",
        summary=summary,
    )
    session.add(case)
    return case


def resolve_dispute_record(
    session: Session,
    *,
    admin: User,
    dispute: ReviewDispute,
    decision: str,
    notes: str = "",
) -> ReviewDispute:
    """Resolve a review dispute and synchronize the review, linked OpsReviewCase, and rating trend."""
    if dispute.status != "open":
        raise HTTPException(status_code=400, detail="Dispute has already been resolved")
    review = session.get(Review, dispute.review_id)
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")

    clean_notes = notes.strip()
    now = utc_now()
    dispute.status = "kept" if decision == "keep" else "removed"
    dispute.resolution_notes = clean_notes
    dispute.resolved_by_id = admin.id
    dispute.resolved_at = now
    session.add(dispute)

    if decision == "remove":
        review.moderation_status = "removed"
        review.moderation_notes = clean_notes or "Removed after Ops dispute review."
        review.moderated_by_id = admin.id
        review.moderated_at = now
        review.updated_at = now
        session.add(review)
        session.flush()
        evaluate_agent_rating_trend(session, review.agent_id)

    linked_cases = session.exec(
        select(OpsReviewCase).where(
            OpsReviewCase.related_entity_id == dispute.id,
            OpsReviewCase.status == "open",
        )
    ).all()
    for c in linked_cases:
        c.status = "resolved"
        c.outcome = "keep_review" if decision == "keep" else "remove_review"
        c.resolution_notes = clean_notes
        c.reviewed_by_id = admin.id
        c.resolved_at = now
        session.add(c)

    agent = session.get(User, review.agent_id)
    if agent:
        notify_user(
            session,
            user=agent,
            category="ops",
            title="Review dispute resolved",
            body=(
                "Ops reviewed your dispute and removed the review."
                if decision == "remove"
                else "Ops reviewed your dispute and kept the verified review published."
            ),
            target_route="/studio/deals",
            send_push=True,
            send_email=False,
            metadata={"review_id": review.id, "dispute_id": dispute.id},
        )

    customer = session.get(User, review.customer_id)
    if customer and decision == "remove":
        notify_user(
            session,
            user=customer,
            category="review_prompt",
            title="Update on your published review",
            body=clean_notes or "Your review was removed following an Ops dispute review.",
            target_route="/account",
            send_push=False,
            send_email=False,
            metadata={"review_id": review.id},
        )

    return dispute
