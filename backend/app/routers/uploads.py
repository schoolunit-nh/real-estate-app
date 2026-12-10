from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from ..config import get_settings
from ..models.user import User
from ..rbac import get_current_user
from ..security import new_id
from ..services.image_processor import IMAGE_EXTENSIONS, process_uploaded_image

router = APIRouter(prefix="/api/uploads", tags=["uploads"])
settings = get_settings()

ALLOWED_EXTENSIONS = IMAGE_EXTENSIONS | {".pdf"}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024


@router.post("")
async def upload_file(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: jpg, jpeg, png, webp, pdf",
        )

    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 10 MB upload limit")

    upload_dir = Path(settings.uploads_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    file_id = new_id()

    if ext == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="Invalid PDF file header")
        safe_name = f"{file_id}.pdf"
        target_path = upload_dir / safe_name
        target_path.write_bytes(content)
        return {
            "url": f"/uploads/{safe_name}",
            "thumbnail_url": None,
            "filename": file.filename or safe_name,
            "content_type": file.content_type or "application/pdf",
            "format": "pdf",
            "size_bytes": len(content),
        }

    try:
        processed = process_uploaded_image(content, upload_dir, file_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stem = Path(file.filename or file_id).stem or file_id
    return {
        **processed,
        "filename": f"{stem}.webp",
    }
