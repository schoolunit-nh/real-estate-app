from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlmodel import Field, Session, SQLModel, func, or_, select

from ..database import get_session
from ..models.ops import AgentCancellationLog, OpsReviewCase, OpsSettings
from ..models.payment import Payment
from ..models.review import Review, ReviewDispute
from ..models.user import User
from ..rbac import require_permission
from ..schemas.auth import UserSummary
from ..security import revoke_user_sessions, utc_now
from ..services.hydrators import load_properties_map, load_users_map, to_user_summary
from ..services.notifications import notify_user
from ..services.review_moderation import resolve_dispute_record

router = APIRouter(prefix="/api/ops", tags=["ops"])


class OpsSettingsRead(SQLModel):
    cancellation_threshold_count: int
    cancellation_window_days: int
    low_rating_threshold: float
    low_rating_min_reviews: int
    booking_response_window_hours: int
    booking_payment_window_hours: int
    booking_platform_fee_ngn: int
    updated_at: datetime


class OpsSettingsUpdate(SQLModel):
    cancellation_threshold_count: Optional[int] = Field(default=None, ge=1, le=100)
    cancellation_window_days: Optional[int] = Field(default=None, ge=1, le=365)
    low_rating_threshold: Optional[float] = Field(default=None, ge=1.0, le=5.0)
    low_rating_min_reviews: Optional[int] = Field(default=None, ge=1, le=100)
    booking_response_window_hours: Optional[int] = Field(default=None, ge=1, le=168)
    booking_payment_window_hours: Optional[int] = Field(default=None, ge=1, le=168)
    booking_platform_fee_ngn: Optional[int] = Field(default=None, ge=0, le=500000)


class OpsDisputedReviewSnippet(SQLModel):
    review_id: str
    rating: int
    comment: str
    tags: List[str] = []
    moderation_status: str
    customer_name: str
    property_title: str


class OpsReviewCaseRead(SQLModel):
    id: str
    agent_id: str
    trigger_type: str
    status: str
    summary: str
    related_entity_id: Optional[str] = None
    outcome: Optional[str] = None
    resolution_notes: str
    reviewed_by_id: Optional[str] = None
    reviewed_by_name: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None
    agent: Optional[UserSummary] = None
    disputed_review: Optional[OpsDisputedReviewSnippet] = None


class OpsResolveCaseRequest(SQLModel):
    outcome: Literal["warning", "lower_ranking", "suspend", "keep_review", "remove_review", "dismissed"]
    notes: str = ""


class AgentCancellationLogRead(SQLModel):
    id: str
    inspection_id: str
    reason: str
    notice_minutes: int
    is_no_show: bool
    created_at: datetime


class AgentOpsRecordRead(SQLModel):
    agent: UserSummary
    warning_count: int
    ranking_penalty: int
    is_suspended: bool
    cancellations_total: int
    cancellation_logs: List[AgentCancellationLogRead]
    open_cases_count: int
    prior_cases: List[OpsReviewCaseRead] = []


def _get_settings(session: Session) -> OpsSettings:
    cfg = session.get(OpsSettings, "default")
    if not cfg:
        cfg = OpsSettings(id="default")
        session.add(cfg)
        session.commit()
        session.refresh(cfg)
    return cfg


@router.get("/settings", response_model=OpsSettingsRead)
def get_ops_settings(
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    cfg = _get_settings(session)
    return OpsSettingsRead.model_validate(cfg)


@router.patch("/settings", response_model=OpsSettingsRead)
def update_ops_settings(
    payload: OpsSettingsUpdate,
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    cfg = _get_settings(session)
    if payload.cancellation_threshold_count is not None:
        cfg.cancellation_threshold_count = payload.cancellation_threshold_count
    if payload.cancellation_window_days is not None:
        cfg.cancellation_window_days = payload.cancellation_window_days
    if payload.low_rating_threshold is not None:
        cfg.low_rating_threshold = payload.low_rating_threshold
    if payload.low_rating_min_reviews is not None:
        cfg.low_rating_min_reviews = payload.low_rating_min_reviews
    if payload.booking_response_window_hours is not None:
        cfg.booking_response_window_hours = payload.booking_response_window_hours
    if payload.booking_payment_window_hours is not None:
        cfg.booking_payment_window_hours = payload.booking_payment_window_hours
    if payload.booking_platform_fee_ngn is not None:
        cfg.booking_platform_fee_ngn = payload.booking_platform_fee_ngn
    cfg.updated_at = utc_now()
    session.add(cfg)
    session.commit()
    session.refresh(cfg)
    return OpsSettingsRead.model_validate(cfg)


class OpsQueueCounts(SQLModel):
    cases_open: int
    cases_resolved: int
    reviews_pending_moderation: int
    reviews_held: int
    reviews_published: int
    reviews_removed: int
    payments_flagged_reconciliation: int = 0
    payments_resolved_reconciliation: int = 0
    payments_all_reconciliation: int = 0


@router.get("/queue-counts", response_model=OpsQueueCounts)
def get_ops_queue_counts(
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    """Per-status totals so the Ops page can paginate both queues and label its tabs."""
    case_counts = dict(
        session.exec(
            select(OpsReviewCase.status, func.count()).group_by(OpsReviewCase.status)
        ).all()
    )
    review_counts = dict(
        session.exec(
            select(Review.moderation_status, func.count()).group_by(Review.moderation_status)
        ).all()
    )
    flagged_payments = session.exec(
        select(func.count(Payment.id)).where(Payment.reconciliation_status == "flagged")
    ).one()
    resolved_payments = session.exec(
        select(func.count(Payment.id)).where(Payment.reconciliation_status.in_(["refund_marked", "honor_booking", "dismissed", "resolved"]))
    ).one()
    all_recon_payments = session.exec(
        select(func.count(Payment.id)).where(Payment.reconciliation_status != "none")
    ).one()
    return OpsQueueCounts(
        cases_open=int(case_counts.get("open", 0)),
        cases_resolved=int(case_counts.get("resolved", 0)),
        reviews_pending_moderation=int(review_counts.get("pending_moderation", 0)),
        reviews_held=int(review_counts.get("held", 0)),
        reviews_published=int(review_counts.get("published", 0)),
        reviews_removed=int(review_counts.get("removed", 0)),
        payments_flagged_reconciliation=int(flagged_payments or 0),
        payments_resolved_reconciliation=int(resolved_payments or 0),
        payments_all_reconciliation=int(all_recon_payments or 0),
    )


@router.get("/cases", response_model=List[OpsReviewCaseRead])
def list_ops_cases(
    status: Optional[str] = None,
    trigger_type: Optional[str] = None,
    q: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    stmt = select(OpsReviewCase)
    if status:
        stmt = stmt.where(OpsReviewCase.status == status)
    if trigger_type:
        stmt = stmt.where(OpsReviewCase.trigger_type == trigger_type)
    term = (q or "").strip().lower()
    if term:
        matching_user_ids = session.exec(
            select(User.id).where(
                or_(
                    func.lower(User.name).like(f"%{term}%"),
                    func.lower(User.email).like(f"%{term}%"),
                )
            )
        ).all()
        conds = [
            func.lower(OpsReviewCase.summary).like(f"%{term}%"),
            func.lower(OpsReviewCase.trigger_type).like(f"%{term}%"),
            func.lower(OpsReviewCase.resolution_notes).like(f"%{term}%"),
        ]
        if matching_user_ids:
            conds.append(OpsReviewCase.agent_id.in_(matching_user_ids))
        stmt = stmt.where(or_(*conds))
    stmt = stmt.order_by(OpsReviewCase.created_at.desc()).offset(offset).limit(limit)
    rows = session.exec(stmt).all()

    dispute_ids = [
        r.related_entity_id
        for r in rows
        if r.trigger_type == "review_dispute" and r.related_entity_id
    ]
    disputes_map: Dict[str, ReviewDispute] = (
        {
            d.id: d
            for d in session.exec(
                select(ReviewDispute).where(ReviewDispute.id.in_(dispute_ids))
            ).all()
        }
        if dispute_ids
        else {}
    )
    review_ids = [d.review_id for d in disputes_map.values()]
    reviews_map: Dict[str, Review] = (
        {
            rev.id: rev
            for rev in session.exec(select(Review).where(Review.id.in_(review_ids))).all()
        }
        if review_ids
        else {}
    )
    user_ids = [r.agent_id for r in rows] + [r.reviewed_by_id for r in rows if r.reviewed_by_id] + [rev.customer_id for rev in reviews_map.values()]
    users = load_users_map(session, user_ids)
    props = load_properties_map(session, [rev.property_id for rev in reviews_map.values()])

    result: List[OpsReviewCaseRead] = []
    for r in rows:
        snippet: Optional[OpsDisputedReviewSnippet] = None
        if r.trigger_type == "review_dispute" and r.related_entity_id in disputes_map:
            disp = disputes_map[r.related_entity_id]
            rev = reviews_map.get(disp.review_id)
            if rev:
                cust = users.get(rev.customer_id)
                prop = props.get(rev.property_id)
                snippet = OpsDisputedReviewSnippet(
                    review_id=rev.id,
                    rating=rev.rating,
                    comment=rev.comment,
                    tags=rev.tags or [],
                    moderation_status=rev.moderation_status,
                    customer_name=cust.name if cust else "Verified Customer",
                    property_title=prop.title if prop else rev.property_id,
                )
        result.append(
            OpsReviewCaseRead(
                id=r.id,
                agent_id=r.agent_id,
                trigger_type=r.trigger_type,
                status=r.status,
                summary=r.summary,
                related_entity_id=r.related_entity_id,
                outcome=r.outcome,
                resolution_notes=r.resolution_notes,
                reviewed_by_id=r.reviewed_by_id,
                reviewed_by_name=users[r.reviewed_by_id].name if r.reviewed_by_id and r.reviewed_by_id in users else None,
                created_at=r.created_at,
                resolved_at=r.resolved_at,
                agent=to_user_summary(users.get(r.agent_id)),
                disputed_review=snippet,
            )
        )
    return result


@router.post("/cases/{case_id}/resolve", response_model=OpsReviewCaseRead)
def resolve_ops_case(
    case_id: str,
    payload: OpsResolveCaseRequest,
    admin: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    case = session.get(OpsReviewCase, case_id)
    if not case:
        raise HTTPException(status_code=404, detail="Ops review case not found")
    if case.status == "resolved":
        raise HTTPException(status_code=400, detail="Ops review case has already been resolved")

    agent = session.get(User, case.agent_id)
    if case.trigger_type == "review_dispute" and payload.outcome in {"keep_review", "remove_review"}:
        if not case.related_entity_id:
            raise HTTPException(status_code=400, detail="Dispute reference missing on Ops case")
        dispute = session.get(ReviewDispute, case.related_entity_id)
        if not dispute:
            raise HTTPException(status_code=404, detail="Linked review dispute not found")
        resolve_dispute_record(
            session,
            admin=admin,
            dispute=dispute,
            decision="keep" if payload.outcome == "keep_review" else "remove",
            notes=payload.notes,
        )
        session.commit()
        session.refresh(case)
        return OpsReviewCaseRead(
            id=case.id,
            agent_id=case.agent_id,
            trigger_type=case.trigger_type,
            status=case.status,
            summary=case.summary,
            related_entity_id=case.related_entity_id,
            outcome=case.outcome,
            resolution_notes=case.resolution_notes,
            reviewed_by_id=case.reviewed_by_id,
            created_at=case.created_at,
            resolved_at=case.resolved_at,
            agent=to_user_summary(agent),
        )

    case.status = "resolved"
    case.outcome = payload.outcome
    case.resolution_notes = payload.notes.strip()
    case.reviewed_by_id = admin.id
    case.resolved_at = utc_now()

    if agent:
        if payload.outcome == "warning":
            agent.warning_count += 1
            notify_user(
                session,
                user=agent,
                category="ops",
                title="Account warning from JajaRent Ops",
                body=payload.notes.strip() or "Ops reviewed your recent viewing reliability and issued a formal warning.",
                target_route="/studio/deals",
                send_push=True,
                send_email=True,
            )
        elif payload.outcome == "lower_ranking":
            agent.ranking_penalty += 1
            notify_user(
                session,
                user=agent,
                category="ops",
                title="Listing ranking adjusted",
                body=payload.notes.strip() or "Your listings have been temporarily lowered in search ranking following an ops review.",
                target_route="/studio",
                send_push=True,
                send_email=True,
            )
        elif payload.outcome == "suspend":
            agent.is_suspended = True
            revoke_user_sessions(session, agent.id)
            notify_user(
                session,
                user=agent,
                category="ops",
                title="Agent account suspended",
                body=payload.notes.strip() or "Your agent account has been suspended pending resolution with JajaRent Ops.",
                target_route="/studio",
                send_push=True,
                send_email=True,
            )
        session.add(agent)

    session.add(case)
    session.commit()
    session.refresh(case)
    return OpsReviewCaseRead(
        id=case.id,
        agent_id=case.agent_id,
        trigger_type=case.trigger_type,
        status=case.status,
        summary=case.summary,
        related_entity_id=case.related_entity_id,
        outcome=case.outcome,
        resolution_notes=case.resolution_notes,
        reviewed_by_id=case.reviewed_by_id,
        created_at=case.created_at,
        resolved_at=case.resolved_at,
        agent=to_user_summary(agent),
    )


@router.get("/agents/{agent_id}/record", response_model=AgentOpsRecordRead)
def get_agent_ops_record(
    agent_id: str,
    _: User = Depends(require_permission("ops.review")),
    session: Session = Depends(get_session),
):
    """Ops-only agent record including cancellation reasons and notice given. Never public."""
    agent = session.get(User, agent_id)
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    logs = session.exec(
        select(AgentCancellationLog)
        .where(AgentCancellationLog.agent_id == agent.id)
        .order_by(AgentCancellationLog.created_at.desc())
    ).all()
    all_cases = session.exec(
        select(OpsReviewCase)
        .where(OpsReviewCase.agent_id == agent.id)
        .order_by(OpsReviewCase.created_at.desc())
        .limit(20)
    ).all()
    open_cases = [c for c in all_cases if c.status == "open"]
    reviewer_map = load_users_map(session, [c.reviewed_by_id for c in all_cases if c.reviewed_by_id])
    return AgentOpsRecordRead(
        agent=to_user_summary(agent),  # type: ignore[arg-type]
        warning_count=agent.warning_count,
        ranking_penalty=agent.ranking_penalty,
        is_suspended=agent.is_suspended,
        cancellations_total=len(logs),
        cancellation_logs=[AgentCancellationLogRead.model_validate(l) for l in logs],
        open_cases_count=len(open_cases),
        prior_cases=[
            OpsReviewCaseRead(
                id=c.id,
                agent_id=c.agent_id,
                trigger_type=c.trigger_type,
                status=c.status,
                summary=c.summary,
                related_entity_id=c.related_entity_id,
                outcome=c.outcome,
                resolution_notes=c.resolution_notes,
                reviewed_by_id=c.reviewed_by_id,
                reviewed_by_name=reviewer_map[c.reviewed_by_id].name if c.reviewed_by_id and c.reviewed_by_id in reviewer_map else None,
                created_at=c.created_at,
                resolved_at=c.resolved_at,
            )
            for c in all_cases
        ],
    )
