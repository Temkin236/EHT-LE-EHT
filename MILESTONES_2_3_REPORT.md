# Milestones 2 and 3 implementation report

## Delivered

- **Awareness:** Public `/awareness` page with first online safety steps, guidance from the FastAPI `/guidance` endpoint, and links to support resources and the evidence timeline. Home and bottom navigation link to it.
- **Safer community posting:** A post containing contact or self-identifying details now gets an educational warning and a redacted draft. The member can edit, use the safer text, or explicitly acknowledge the risk before sharing the original. No post is made when the warning first appears. Helper handoff consent begins unchecked.
- **Evidence analysis:** Authenticated `POST /evidence/analyze` accepts message text and/or a PNG, JPEG, or WebP screenshot (5 MB max). FastAPI validates the image, tries local Tesseract OCR, hashes the original file or submitted text with SHA-256, redacts identifiers, classifies harm, and returns relevant vetted guidance. A manual transcription can replace OCR text and provides a fallback when OCR is unavailable.
- **Private timeline:** `/evidence` lets a member record platform, incident time, a private note, and the original screenshot, then review analysis in time order. Entries persist encrypted in browser IndexedDB with a member-specific, passphrase-derived AES-GCM key. The page supports lock, unlock, screenshot download, and entry deletion. The server does not store evidence records.

## Verification

- FastAPI: 16 tests passed, including auth, redaction, screenshot hash, OCR fallback, invalid image rejection, and nonpublication of evidence in circle posts.
- Web: ESLint passed. Next production build passed after TypeScript correction.
- The local FastAPI OpenAPI route, public guidance endpoint, and both new web pages returned HTTP 200. Docker OCR build and live browser upload remain unverified here because Docker Desktop's engine was unavailable in this environment. Follow README's Milestone 3 checks on a running Docker setup.

## Remaining after Milestone 3

- **Milestone 4:** Generate a structured incident report and downloadable PDF from selected timeline entries, with clear source, dates, hash, redacted sharing option, and vetted referral information.
- The device vault is local to one browser profile; cross-device backup or export would need a separate design. A SHA-256 hash records file integrity within this workflow, not independent proof of when or where the screenshot was created.
- OCR accuracy for Ethiopian languages needs real sample evaluation. Tigrinya currently uses Amharic OCR data as an approximation; Afaan Oromo and Somali use Latin-script OCR.
