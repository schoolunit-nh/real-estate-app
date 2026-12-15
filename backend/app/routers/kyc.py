from datetime import datetime
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, SQLModel, select

from ..database import get_session
from ..models.kyc import AdvertiserKycSubmission
from ..models.user import User
from ..rbac import get_current_user, require_permission
from ..security import new_id, utc_now
from ..services.mono_kyc import MonoIdentityProvider
from ..services.notifications import notify_user

router = APIRouter(prefix="/api/kyc", tags=["kyc"])

MANUAL_WAIT_MESSAGE = "We're reviewing your documents. This takes up to 3 business days."


class KycSubmitRequest(SQLModel):
    id_type: Literal["nin", "bvn", "passport", "drivers_license", "cac"]
    id_number: str
    id_document_url: str
    selfie_url: Optional[str] = None
    business_name: Optional[str] = None


class KycReviewRequest(SQLModel):
    decision: Literal["approve", "reject"]
    notes: str = ""


class KycSubmissionRead(SQLModel):
    id: str
    user_id: str
    user_name: Optional[str] = None
    user_email: Optional[str] = None
    user_role: Optional[str] = None
    id_type: str
    id_number_masked: str
    id_document_url: str
    selfie_url: Optional[str] = None
    business_name: Optional[str] = None
    verification_source: str
    status: str
    nin_verified_by_provider: bool = False
    provider_reference: Optional[str] = None
    provider_error: Optional[str] = None
    reviewer_id: Optional[str] = None
    review_notes: Optional[str] = None
    submitted_at: datetime
    reviewed_at: Optional[datetime] = None
    notice: Optional[str] = None


def _mask_id_number(raw: str) -> str:
    cleaned = raw.strip()
    if len(cleaned) <= 4:
        return "*" * len(cleaned)
    return ("*" * (len(cleaned) - 4)) + cleaned[-4:]


def _to_read(
    sub: AdvertiserKycSubmission,
    user: Optional[User] = None,
    *,
    include_internal: bool = False,
) -> KycSubmissionRead:
    notice = MANUAL_WAIT_MESSAGE if sub.status == "pending_manual_review" else None
    return KycSubmissionRead(
        id=sub.id,
        user_id=sub.user_id,
        user_name=user.name if user else None,
        user_email=user.email if user else None,
        user_role=user.role if user else None,
        id_type=sub.id_type,
        id_number_masked=sub.id_number_masked,
        id_document_url=sub.id_document_url,
        selfie_url=sub.selfie_url,
        business_name=sub.business_name,
        verification_source=sub.verification_source,
        status=sub.status,
        nin_verified_by_provider=bool(getattr(sub, "nin_verified_by_provider", False)),
        provider_reference=sub.provider_reference if include_internal else None,
        provider_error=sub.provider_error if include_internal else None,
        reviewer_id=sub.reviewer_id,
        review_notes=sub.review_notes,
        submitted_at=sub.submitted_at,
        reviewed_at=sub.reviewed_at,
        notice=notice,
    )


@router.get("/me", response_model=Optional[KycSubmissionRead])
def get_my_kyc(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    sub = session.exec(
        select(AdvertiserKycSubmission)
        .where(AdvertiserKycSubmission.user_id == user.id)
        .order_by(AdvertiserKycSubmission.submitted_at.desc())
    ).first()
    if not sub:
        return None
    return _to_read(sub, user)


@router.post("/submit", response_model=KycSubmissionRead, status_code=201)
def submit_kyc(
    payload: KycSubmitRequest,
    user: User = Depends(require_permission("properties.create_draft")),
    session: Session = Depends(get_session),
):
    id_num = payload.id_number.strip()
    if len(id_num) < 5:
        raise HTTPException(status_code=400, detail="Please provide a valid identity number")
    if not payload.id_document_url.strip():
        raise HTTPException(status_code=400, detail="Please upload your identity document scan")

    provider = MonoIdentityProvider()
    check = provider.verify_identity(
        id_type=payload.id_type,
        id_number=id_num,
        full_name=user.name,
        user_id=user.id,
    )

    now = utc_now()
    sub = AdvertiserKycSubmission(
        id=f"kyc-{new_id()}",
        user_id=user.id,
        id_type=payload.id_type,
        id_number_masked=_mask_id_number(id_num),
        id_document_url=payload.id_document_url.strip(),
        selfie_url=payload.selfie_url.strip() if payload.selfie_url else None,
        business_name=payload.business_name.strip() if payload.business_name else user.agency_name,
        verification_source=check.source,
        status="verified" if check.verified else "pending_manual_review",
        nin_verified_by_provider=bool(check.verified and payload.id_type == "nin" and check.source == "mono"),
        provider_reference=check.provider_reference,
        provider_error=check.error_reason,
        submitted_at=now,
        reviewed_at=now if check.verified else None,
    )
    session.add(sub)

    if check.verified:
        user.is_verified_partner = True
        session.add(user)
        notify_user(
            session,
            user=user,
            category="kyc_verification",
            title="Identity verified",
            body="Your identity is verified. Your listings can now go live.",
            target_route="/studio/kyc",
        )
    else:
        notify_user(
            session,
            user=user,
            category="kyc_verification",
            title="Identity check in review",
            body="We're reviewing your documents. This takes up to 3 business days.",
            target_route="/studio/kyc",
        )

    session.commit()
    session.refresh(sub)
    return _to_read(sub, user)


@router.get("/admin/queue", response_model=List[KycSubmissionRead])
def list_kyc_queue(
    status: Optional[str] = None,
    _admin: User = Depends(require_permission("users.manage")),
    session: Session = Depends(get_session),
):
    stmt = select(AdvertiserKycSubmission).order_by(AdvertiserKycSubmission.submitted_at.desc())
    if status:
        stmt = stmt.where(AdvertiserKycSubmission.status == status)
    subs = session.exec(stmt).all()
    user_ids = {s.user_id for s in subs}
    users = (
        {u.id: u for u in session.exec(select(User).where(User.id.in_(user_ids))).all()}
        if user_ids
        else {}
    )
    return [_to_read(s, users.get(s.user_id), include_internal=True) for s in subs]


@router.post("/{kyc_id}/review", response_model=KycSubmissionRead)
def review_kyc_submission(
    kyc_id: str,
    payload: KycReviewRequest,
    admin: User = Depends(require_permission("users.manage")),
    session: Session = Depends(get_session),
):
    sub = session.get(AdvertiserKycSubmission, kyc_id)
    if not sub:
        raise HTTPException(status_code=404, detail="KYC submission not found")
    if payload.decision == "reject" and not payload.notes.strip():
        raise HTTPException(status_code=400, detail="Please provide rejection notes")

    now = utc_now()
    sub.status = "verified" if payload.decision == "approve" else "rejected"
    sub.reviewer_id = admin.id
    sub.review_notes = payload.notes.strip() or None
    sub.reviewed_at = now
    session.add(sub)

    advertiser = session.get(User, sub.user_id)
    if advertiser:
        advertiser.is_verified_partner = payload.decision == "approve"
        session.add(advertiser)
        notify_user(
            session,
            user=advertiser,
            category="kyc_verification",
            title="Advertiser KYC approved" if payload.decision == "approve" else "Advertiser KYC rejected",
            body=(
                "Your identity verification is complete and your partner badge is active."
                if payload.decision == "approve"
                else f"Your KYC submission needs attention: {payload.notes.strip()}"
            ),
            target_route="/studio/kyc",
        )

    session.commit()
    session.refresh(sub)
    return _to_read(sub, advertiser, include_internal=True)
