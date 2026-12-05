# Ehit Le Ehit - Milestone 4 and SRS status

**Review date:** 5 December 2026  
**Submission/runtime repository:** `EHT-LE-EHT` only

## Milestone 4 delivered

- A member selects one or more saved timeline items, edits an incident summary and actions taken, chooses redacted or original transcripts, and downloads a chronological PDF. The PDF lists member-supplied incident dates, app-recorded capture dates, file names, SHA-256 hashes, selected transcripts, AI-assisted labels, and vetted guidance.
- An optional complaint **draft** can be generated, edited, and included in the PDF. It makes no legal claims and is not submitted automatically.
- PDF generation requires a separate consent checkbox. Selected text and metadata go to FastAPI temporarily; screenshots stay in the encrypted browser vault. FastAPI returns the PDF from memory with `Cache-Control: no-store` and creates no report record.
- A helper request requires its own unchecked opt-in. The screen previews the exact redacted text to share. FastAPI runs PII redaction again before storing the consultation. A helper can see unassigned requests or cases assigned to that helper; a second helper cannot respond to another helper's assigned case.
- Account deletion now also deletes that member's encrypted local evidence vault. Public online safety resources and support contacts are linked from the report flow.

## What the web app can do now

- **Entry and safety:** Five-language interface selector; sandbox Fayda/selfie or partner-vouch member entry; random public handle; public online safety resources; calculator or notes decoy; PIN lock; quick exit; optional on-device Privacy Guard; configurable notification preference.
- **Community:** Join circles, view joined-circle conversations, post and reply under a handle, react and report, disappearing post timer, moderation review and appeals. Before sharing identifying details, see an educational warning and redacted draft.
- **Guidance:** Public awareness guide, seeded guidance records marked as pre-launch review drafts, online-harm support contacts, private support prompts for relevant posts, and an AI companion with a local fallback. Companion history stays on the device by default.
- **Evidence:** Authenticated text or screenshot intake; local OCR in the API with a manual transcription fallback; file/text SHA-256; PII redaction; AI/rule classification; encrypted, passphrase-held browser timeline with download and deletion of original screenshots.
- **Documents and people:** Member-reviewed incident-report PDF, optional editable complaint draft, separate consented helper request, and a helper console with one response. No police or platform complaint is filed by the app.
- **Operations:** Moderator queue and action logs; partner aggregate dashboard with minimum group size; staff and helper onboarding tools. Peer matching remains a mockup.

## SRS v1 assessment

| Requirement area | Prototype status | Material limit |
| --- | --- | --- |
| FR-1 verification | Partial | Fayda/selfie is sandbox only; no real identity provider or eligibility proof. Partner-vouch demo codes are synthetic. |
| FR-2 circles | Built for demo | Member access is enforced; private helper image sharing and full disappearing chat are absent. |
| FR-3 moderation | Built for demo | Five-language classifier, PII warning, review and appeal exist; real per-language accuracy and false-positive rates have not been validated. |
| FR-4 private guidance | Partial by product decision | Public online safety resources, private prompts, and opt-in handoff exist. The emergency-response emphasis and broad hotline list in SRS v1 were deliberately removed from the main experience; service availability and escalation protocols still require partner confirmation. |
| FR-5 companion | Partial | Grounded replies and device-held history exist; human review of advice and local-language quality remain. |
| FR-6 evidence | Built for demo | Encrypted local entries and PDF summary exist; OCR accuracy, long-term backup/restore, and independent chain-of-custody proof do not. |
| FR-7 matching | Mockup | No real matching or opt-out logic. |
| FR-8 analytics | Built for demo | Minimum group-size suppression exists; pilot privacy review and production data separation remain. |
| FR-9 moderation tooling | Built for demo | Queue, actions, logs, and appeals exist; trained operational reviewers are not established. |
| FR-10 safety | Partial | Quick exit and decoy exist; a browser cannot guarantee recent-apps preview clearing. Notification setting is not an actual push-notification service. |
| FR-11 helpers | Partial | Consented request and restricted helper response exist; no continuous one-to-one private chat or item-level sharing/revocation. |
| NFR, PR, SEC, SD, UX | Partial | Low-end 3G performance, scale, availability, encrypted server-at-rest, retention enforcement, security review, native-speaker testing, and partner/legal review remain unverified. |

The SRS Section 11's six acceptance criteria are covered by the current synthetic API acceptance test. This is prototype coverage, not validation with real users or real evidence. The later Concept v2 roadmap proposes anonymous member entry and one-to-one support, which are **not** implemented; the user-approved hackathon path remains a verified community with an optional evidence workspace.

**Product scope correction:** Ehit's visible help path now focuses on online harassment, stalking, blackmail, account safety, legal aid, and emotional support. `/resources` is public; the old `/crisis` URL redirects there. Repeated urgent/emergency buttons and the calculator SOS control have been removed. This intentionally changes the SRS v1 UX-1 emergency presentation, while keeping the underlying support and referral API for future policy decisions.

## Verification performed

- 18 FastAPI tests passed, including a two-event chronological PDF, authentication, no report record, consent refusal, helper redaction, and cross-helper access denial.
- Next.js lint and production build passed.
- A synthetic English/Amharic two-event PDF was generated, text-extracted, rendered, and visually inspected; dates, hash, guidance, draft, and page layout were legible.
- Docker engine was unavailable here, so the full Compose startup and live Tesseract upload were not executed. The Dockerfile includes Amharic/English OCR and Noto fonts. README has the single-repository command and demo steps.

## Next work, in priority order

1. Run the full Docker demo with synthetic screenshots; fix any deployment or OCR issue found.
2. Replace the sandbox verification with an approved real flow, or explicitly adopt Concept v2's anonymous member model. The two product models require a decision before a pilot.
3. Have Ethiopian-language speakers and qualified service partners review guidance, moderation, OCR, complaint wording, and referral availability. Test high-severity recall, precision, and survivor-disclosure false positives per language.
4. Build genuinely private assigned helper chat with per-item sharing and withdrawal; complete retention, backups, encrypted server storage, security review, and low-end device testing.
5. Add secure vault backup/restore and a reviewed platform takedown-request draft if these remain in scope.

## SafeNet.ai folder decision

Ehit now runs the core demo without SafeNet.ai: resources/guidance, evidence OCR and analysis, local timeline, and PDF export are integrated. **Do not include SafeNet.ai in the submitted runtime.** Keep it as a separate reference or archive for now, because it still contains a broader organization directory, platform reporting links, and multilingual complaint layouts that were not migrated or partner-reviewed in Ehit. Its README also makes unverified claims such as court-ready evidence and guaranteed anonymity. Delete the folder only after preserving any source or licensed assets you intend to reuse and confirming no teammate depends on its deployment. Deletion is not required for the Ehit demo.
