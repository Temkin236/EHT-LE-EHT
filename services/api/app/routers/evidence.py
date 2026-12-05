"""Private, stateless evidence analysis for the member's device-held timeline."""

from __future__ import annotations

import hashlib
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_member
from app.core.rate_limit import posting_limiter
from app.db.models import Member, VettedGuidanceDoc
from app.db.session import get_db
from app.schemas.evidence_report import IncidentReportRequest, ReportEntry
from app.services.evidence_ai import assess_evidence_content
from app.services.evidence_ocr import (
    ALLOWED_IMAGE_TYPES,
    MAX_FILE_BYTES,
    InvalidEvidenceImage,
    OcrUnavailable,
    extract_text_from_image,
)
from app.services.incident_report import build_incident_pdf
from app.services.pii import scan_and_scrub_pii

router = APIRouter(prefix="/evidence", tags=["evidence"])


def _is_entry_non_abusive(entry: ReportEntry) -> bool:
    if entry.document_worthy is False:
        return True
    harm_cats = [c for c in entry.categories if c != "non_abusive"]
    if "non_abusive" in entry.categories and not harm_cats and not entry.crisis_signals and entry.severity == "none":
        return True
    return False


@router.post("/report.pdf")
def export_incident_report(
    payload: IncidentReportRequest,
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> Response:
    """Return a PDF from selected entries; do not save report content or screenshots."""
    if member.role != "member":
        raise HTTPException(status_code=403, detail="Member access required.")
    if all(_is_entry_non_abusive(entry) for entry in payload.entries):
        raise HTTPException(
            status_code=400,
            detail=(
                "These entries were flagged as non-abusive and do not require an incident report. "
                "Select entries that document harassment, threats, or unwanted contact."
            ),
        )
    posting_limiter.check(f"report:{member.id}")
    topic = payload.case_category
    guide = db.scalar(select(VettedGuidanceDoc).where(VettedGuidanceDoc.topic == topic))
    guidance = None
    if guide:
        language = member.preferred_language
        guidance = {
            "title": guide.titles.get(language) or guide.titles.get("en", ""),
            "steps": guide.body.get(language) or guide.body.get("en", []),
            "reviewed_by": guide.reviewed_by,
            "last_verified_at": guide.last_verified_at,
        }
    pdf = build_incident_pdf(payload, guidance)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="ehit-incident-report.pdf"', "Cache-Control": "no-store"},
    )


@router.post("/analyze")
async def analyze_evidence(
    request: Request,
    file: UploadFile | None = File(default=None),
    text: str = Form(default=""),
    note: str = Form(default=""),
    language: Literal["am", "om", "ti", "so", "en"] = Form(default="am"),
    member: Member = Depends(get_current_member),
    db: Session = Depends(get_db),
) -> dict:
    """OCR and assess evidence without storing screenshot bytes or text on the server."""
    if member.role != "member":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Member access required.")
    posting_limiter.check(f"evidence:{member.id}")
    manual_text = text.strip()
    note_text = note.strip()
    if len(manual_text) > 10000:
        raise HTTPException(status_code=400, detail="Text is too long (10,000 character maximum).")
    if len(note_text) > 2000:
        raise HTTPException(status_code=400, detail="Note is too long (2,000 character maximum).")

    image_hash: str | None = None
    ocr_text = ""
    ocr_status = "not_requested"
    if file is not None:
        try:
            if file.content_type not in ALLOWED_IMAGE_TYPES:
                raise HTTPException(status_code=400, detail="Use a PNG, JPEG, or WebP screenshot.")
            image_bytes = await file.read(MAX_FILE_BYTES + 1)
            if len(image_bytes) > MAX_FILE_BYTES:
                raise HTTPException(status_code=413, detail="Screenshot must be 5 MB or smaller.")
            image_hash = hashlib.sha256(image_bytes).hexdigest()
            try:
                ocr_text = extract_text_from_image(image_bytes, language)
                ocr_status = "completed" if ocr_text else "no_text_found"
            except InvalidEvidenceImage as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            except OcrUnavailable:
                ocr_status = "unavailable"
        finally:
            await file.close()

    # Manual corrections take priority over OCR. Both remain private to the response.
    analysis_text = manual_text or ocr_text
    if not analysis_text:
        detail = "Enter the message text or a manual transcription."
        if file is not None:
            detail = "No readable text was extracted. Enter a manual transcription to analyze this screenshot."
        raise HTTPException(status_code=422, detail=detail)

    pii = scan_and_scrub_pii(analysis_text)
    evaluation = assess_evidence_content(
        analysis_text,
        note=note_text,
        preferred_language=language,
    )

    guidance = None
    if evaluation.document_worthy:
        topic = next(
            (signal for signal in evaluation.crisis_signals if signal in {"blackmail", "stalking", "ncii"}),
            "rights_and_privacy",
        )
        guide = db.scalar(select(VettedGuidanceDoc).where(VettedGuidanceDoc.topic == topic))
        if guide:
            guidance = {
                "title": guide.titles.get(language) or guide.titles.get("en", ""),
                "steps": guide.body.get(language) or guide.body.get("en", []),
                "reviewed_by": guide.reviewed_by,
                "last_verified_at": guide.last_verified_at,
            }

    return {
        "file_sha256": image_hash or hashlib.sha256(analysis_text.encode("utf-8")).hexdigest(),
        "hash_source": "original_file" if image_hash else "submitted_text",
        "ocr_status": ocr_status,
        "transcript_source": "manual" if manual_text else "ocr",
        "extracted_text": analysis_text,
        "redacted_text": pii.redacted_text,
        "pii_types": pii.found_types,
        "privacy_warnings": pii.self_identifying_warnings,
        "assessment": {
            "verdict": evaluation.verdict,
            "document_worthy": evaluation.document_worthy,
            "report_recommended": evaluation.report_recommended,
            "categories": evaluation.categories,
            "crisis_signals": evaluation.crisis_signals,
            "severity": evaluation.severity,
            "confidence": evaluation.confidence,
            "reason": evaluation.reason,
            "advice": evaluation.advice,
            "action_steps": evaluation.action_steps,
            "model_used": evaluation.model_used,
        },
        "guidance": guidance,
        "privacy_note": "Analysis is returned to your browser; this endpoint does not save the screenshot or transcript.",
    }
