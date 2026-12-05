"""Create a structured PDF entirely in memory from member-selected entries."""

from __future__ import annotations

from html import escape
from io import BytesIO
from pathlib import Path
import re

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import CondPageBreak, KeepTogether, Paragraph, SimpleDocTemplate, Spacer

from app.schemas.evidence_report import IncidentReportRequest

_ETHIOPIC_RUN_RE = re.compile(r"([\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]+)")


def _register_first_font(reg_name: str, candidates: tuple[Path, ...]) -> str | None:
    """Register the first available TTF font cleanly so Latin and Ethiopic glyphs never collide."""
    if reg_name in pdfmetrics.getRegisteredFontNames():
        return reg_name
    for candidate in candidates:
        if candidate.exists():
            try:
                pdfmetrics.registerFont(TTFont(reg_name, str(candidate)))
                return reg_name
            except Exception:
                continue
    return None


def _report_fonts() -> tuple[str, str | None]:
    latin_font = _register_first_font(
        "EhitReportLatin",
        (
            Path("/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"),
            Path("/usr/share/fonts/noto/NotoSans-Regular.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/TTF/DejaVuSans.ttf"),
            Path("C:/Windows/Fonts/segoeui.ttf"),
        ),
    ) or "Helvetica"
    ethiopic_font = _register_first_font(
        "EhitReportEthiopic",
        (
            Path("/usr/share/fonts/truetype/noto/NotoSansEthiopic-Regular.ttf"),
            Path("/usr/share/fonts/noto/NotoSansEthiopic-Regular.ttf"),
            Path("C:/Windows/Fonts/ebrima.ttf"),
            Path("C:/Windows/Fonts/nyala.ttf"),
        ),
    )
    return latin_font, ethiopic_font


def _safe(value: str, ethiopic_font: str | None = None) -> str:
    escaped = escape(value, quote=False)
    if ethiopic_font:
        escaped = _ETHIOPIC_RUN_RE.sub(rf'<font name="{ethiopic_font}">\1</font>', escaped)
    return escaped.replace("\n", "<br/>")


def build_incident_pdf(payload: IncidentReportRequest, guidance: dict | None) -> bytes:
    """Generate a factual aid document, without claims of legal proof or filing."""
    font, ethiopic_font = _report_fonts()
    safe = lambda text: _safe(text, ethiopic_font)
    body = ParagraphStyle("body", fontName=font, fontSize=9, leading=13, textColor=colors.HexColor("#26352F"), spaceAfter=5, splitLongWords=1)
    title = ParagraphStyle("title", parent=body, fontSize=17, leading=22, textColor=colors.HexColor("#315F52"), spaceAfter=9)
    heading = ParagraphStyle("heading", parent=body, fontSize=12, leading=16, textColor=colors.HexColor("#315F52"), spaceBefore=8, spaceAfter=5)
    small = ParagraphStyle("small", parent=body, fontSize=8, leading=10.5, textColor=colors.HexColor("#5D665F"))

    story = [
        Paragraph("Ehit Le Ehit - Incident Report", title),
        Paragraph("Prepared from entries selected by the member. Review every detail before sharing. This is not a police filing or a finding of fact.", small),
        Paragraph("Incident summary", heading),
        Paragraph(safe(payload.summary), body),
    ]
    if payload.actions_taken:
        story += [Paragraph("Actions taken (member account)", heading), Paragraph(safe(payload.actions_taken), body)]
    story += [
        Paragraph("Chronological timeline", heading),
        Paragraph(f"{len(payload.entries)} selected item(s). Incident times were supplied by the member; capture times were recorded by the app. Neither timestamp is independently verified.", small),
    ]

    for number, entry in enumerate(sorted(payload.entries, key=lambda item: item.occurred_at), 1):
        section = [
            Paragraph(f"{number}. {safe(entry.platform)} - {safe(entry.occurred_at.isoformat())}", heading),
            Paragraph(f"Recorded: {safe(entry.captured_at.isoformat())}", body),
        ]
        if entry.note:
            section.append(Paragraph(f"Member note: {safe(entry.note)}", body))
        if entry.file_name:
            section.append(Paragraph(f"Original file name (member supplied): {safe(entry.file_name)}", body))
        section += [
            Paragraph(f"SHA-256 of {safe(entry.hash_source.replace('_', ' '))}: {safe(entry.file_sha256)}", small),
            Paragraph(f"Selected transcript ({payload.transcript_mode}): {safe(entry.transcript or '[none provided]')}", body),
            Paragraph("AI-assisted assessment (unverified): " + safe(", ".join(entry.categories + entry.crisis_signals) or "no category identified") + f"; severity {safe(entry.severity)}.", small),
            Spacer(1, 5),
        ]
        story.append(KeepTogether(section[:2]))
        story.extend(section[2:])

    if guidance:
        story += [Paragraph("Safety guidance to review", heading), Paragraph(safe(guidance["title"]), body)]
        for index, step in enumerate(guidance["steps"], 1):
            story.append(Paragraph(f"{index}. {safe(step)}", body))
        story.append(Paragraph(f"Source record: {safe(guidance['reviewed_by'])}; dated {safe(guidance['last_verified_at'])}. Confirm current service details before relying on them.", small))

    if payload.complaint_draft:
        story += [
            CondPageBreak(85),
            Paragraph("Optional complaint draft - review and edit before use", heading),
            Paragraph(safe(payload.complaint_draft), body),
            Paragraph("This draft is not submitted anywhere. A qualified helper can review it. No legal conclusion is implied.", small),
        ]

    story += [
        CondPageBreak(80),
        Paragraph("Evidence and AI limits", heading),
        Paragraph("A hash helps compare a file with a later copy; it does not prove who created it, when an incident happened, or legal admissibility. OCR and AI labels can be wrong. Original screenshots are not embedded in this report; keep them separately if needed.", small),
    ]

    output = BytesIO()
    document = SimpleDocTemplate(output, pagesize=A4, rightMargin=45, leftMargin=45, topMargin=48, bottomMargin=48, title="Ehit Le Ehit Incident Report")

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont(font, 8)
        canvas.setFillColor(colors.HexColor("#777777"))
        canvas.drawString(45, 26, "Private member export - share only when you choose")
        canvas.drawRightString(A4[0] - 45, 26, f"Page {doc.page}")
        canvas.restoreState()

    document.build(story, onFirstPage=footer, onLaterPages=footer)
    return output.getvalue()
