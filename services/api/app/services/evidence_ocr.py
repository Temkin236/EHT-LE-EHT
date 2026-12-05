"""Transient screenshot validation and OCR. Image bytes are never persisted here."""

from __future__ import annotations

from io import BytesIO

import pytesseract
from PIL import Image, ImageFilter, ImageOps, UnidentifiedImageError


MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


class InvalidEvidenceImage(ValueError):
    pass


class OcrUnavailable(RuntimeError):
    pass


def extract_text_from_image(image_bytes: bytes, language: str) -> str:
    """Validate an image, preprocess it, then OCR in memory with local Tesseract."""
    try:
        with Image.open(BytesIO(image_bytes)) as source:
            if source.width * source.height > MAX_IMAGE_PIXELS:
                raise InvalidEvidenceImage("Image dimensions are too large.")
            source.verify()
        with Image.open(BytesIO(image_bytes)) as source:
            normalized = ImageOps.autocontrast(ImageOps.grayscale(source))
            prepared = normalized.filter(ImageFilter.UnsharpMask(radius=1, percent=130))
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise InvalidEvidenceImage("The uploaded file is not a readable image.") from exc

    # As in SafeNet's prototype, Amharic data is used for Ge'ez-script OCR.
    # Afaan Oromo and Somali use English/Latin data; users can correct the transcript.
    tess_lang = "amh+eng" if language in {"am", "ti"} else "eng"
    try:
        text = pytesseract.image_to_string(prepared, lang=tess_lang)
    except (pytesseract.TesseractNotFoundError, pytesseract.TesseractError) as exc:
        raise OcrUnavailable("OCR is unavailable; enter a manual transcription.") from exc
    return "\n".join(line.strip() for line in text.splitlines() if line.strip())
