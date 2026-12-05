# ምርኩዝ

ምርኩዝ is a privacy-focused community prototype for women facing online harassment. Members join topic circles under a random handle, read and take part in conversations, and can reach online safety guidance, support contacts, and verified-role helpers. The same app includes a public safety guide and a private evidence timeline.

## Run the prototype

The repository contains the Next.js web app, FastAPI service, and PostgreSQL setup. Start Docker Desktop, then run these commands from the repository root:

```powershell
docker compose --env-file .env -f infra/docker-compose.yml --profile full up -d --build
```

Open <http://localhost:3000>. The API health endpoint is <http://localhost:8000/health>.

The member-facing help path is **Learn** and **Support resources** (`/resources`): practical steps for online harassment, blackmail, stalking, and account safety, plus legal and emotional support contacts. The old `/crisis` URL redirects to this page. Ehit does not claim to provide emergency response.

The public landing page is `/`. It links to Learn, Support resources, and Join. After joining, members land on `/app`, where Community, AI companion, and Evidence timeline are grouped. Member tools require a session; circle posts additionally require joining that circle. The web UI limits post text selection, copying, dragging, context menus, and printing. No website can reliably prevent operating system screenshots, another camera, or a determined user from recording visible text. The posting flow tells members to remove identifying details before sharing.

## Check the community feed, questions, and polls

1. Rebuild the API after pulling these changes. The API container runs `alembic upgrade head` at startup; the new migration adds post types and private poll votes.
2. Sign in as a member and open **Community**. You should see recent posts from joined circles, search, All posts / Questions / Polls filters, and a circle picker for **New post**.
3. Choose a joined circle and select **New post**. Try Story, Question, and Poll. A poll needs 2 to 5 distinct choices. The same safety warning and moderation flow apply to the question and every poll choice.
4. Vote on a poll. Results appear as percentages; change your choice or remove your vote. Refresh and confirm the vote persists. Another joined member can vote once independently, while an unjoined member cannot read or vote in that circle.
5. Open a question, select **Reply**, submit a safe response, and expand **Replies**. Report and support controls remain on each post.

The feed layout uses the supplied Flo screenshots as interaction inspiration while retaining Ehit's own colors, anonymous handles, access rules, and safer posting flow. Poll votes are stored per member but only aggregate counts and the current viewer's choice are returned.

Keep an existing `.env` file. For a new setup, copy `.env.example` to `.env`. Before starting Docker, ensure `.env` has non-empty `DB_PASSWORD`, `JWT_SECRET`, and `ID_HASH_PEPPER` values. Use long random values; do not commit or share them. Docker Compose supplies the local database URL to the API container, even if `DATABASE_URL` in `.env` points elsewhere.

To inspect startup failures:

```powershell
docker compose --env-file .env -f infra/docker-compose.yml --profile full logs --tail=100 api web db
```

## Check Milestone 1: community entry

1. Open the public home page. It shows Learn, Support resources, and **Join the community**; member tools do not appear in public navigation.
2. Open Community as a visitor. You should see a join prompt, without access to conversations. The safety guide and support resources remain public.
3. Select **Join Community**, read the disclosure, and use the **Partner Vouch** tab with the synthetic demo code `EHIT-VOUCH-2026`. Accept the disclosure. This code is single-use; a fresh demo database also has `EHIT-VOUCH-OROMIA`.
4. After joining, you should land on `/app`. Open Community to see recent conversations from circles you joined. Open a circle to read its posts and reply. Use **Browse circles** to join another topic.
5. A verified member who has **not** joined a circle must receive HTTP 403 when requesting that circle's posts. The UI directs them to join first.
6. In a circle, try selecting, copying, right-clicking, dragging, and printing a post. The web UI limits these actions for displayed posts. The feed and posting warning clearly explain that device screenshots cannot be blocked.

The Fayda/selfie path is a **sandbox simulation**. Use synthetic test details only.

## Check Milestone 2: awareness and safer posting

1. Open **Learn** in the bottom navigation or **Learn safer online steps** on the home page. The guide is public, even before joining. With the API running, it loads reviewed guidance for blackmail, stalking, and privacy in the selected language. The first safe steps stay visible if the API is offline.
2. Join a circle and start a post containing a synthetic phone number such as `0911000000`. Select **Post**. The app explains the exposure risk and shows a redacted version. **Use Safer Version** places that text into the composer for review. **Share Original Anyway** requires explicit acknowledgement. No post is made until a choice is submitted.
3. For posts requesting a helper handoff, the consent box starts unchecked.

## Check Milestone 3: private evidence timeline

1. As a member, select **Private evidence timeline** on the home page, or open `/evidence`. Create a passphrase of at least eight characters and unlock the device vault.
2. Enter a platform and incident time, then paste a synthetic message containing `0911000000` and the word `blackmail`. Read and accept the analysis disclosure, then select **Analyze and save to timeline**.
3. The saved timeline should show incident and capture times, a SHA-256 hash, classification tags, a PII warning, redacted text, and guidance. Lock the vault or refresh the page, then unlock with the same passphrase; the entry should remain. An incorrect passphrase should fail.
4. Upload a PNG, JPEG, or WebP screenshot up to 5 MB. Docker installs Tesseract with English and Amharic OCR data. You can correct OCR by entering a transcription; if OCR cannot read the screenshot, enter a transcription and submit again. Tigrinya currently uses Amharic OCR data as an approximation; Afaan Oromo and Somali use Latin-script OCR.
5. Download the original screenshot from an entry and delete an entry if needed. Original screenshots and transcripts are encrypted in this browser's IndexedDB using a passphrase-derived AES-GCM key. They do not sync across devices. Losing the passphrase or clearing browser data loses the vault; keep a separate secure backup.

The analysis request sends selected evidence to Ehit's FastAPI temporarily. If `GEMINI_API_KEY` is configured, the classifier sends redacted text to Gemini. The API does not create evidence records.

## Check Milestone 4: report, guidance, and helper request

1. In `/evidence`, unlock your vault and save two **synthetic** incidents with different dates. Select both under **Prepare a report from your timeline**. Enter a summary and optional actions taken.
2. Leave **Include original transcripts** unchecked for a redacted report. Optionally select **Include an editable complaint draft**, read and edit the draft, then check the PDF disclosure and select **Download incident-report PDF**. The PDF should show events in chronological order, timestamps, hashes, selected transcripts, guidance, and the clearly labeled draft. It does **not** embed screenshots or file a complaint.
3. Select a helper category. Read **Exactly what will be shared**. Check the separate helper opt-in and select **Request a helper**. The helper request contains only that redacted preview. Open **Support resources** for public online safety steps and contact options. A helper account can respond through its console; there is no ongoing private chat yet.
4. In **Safety**, delete a synthetic member account if you want to test cleanup. The app removes that member's encrypted browser vault as well as server content; download any report or original screenshot first.

### One-repository demo route

Run the single Docker Compose command above from **EHT-LE-EHT**. Open `/settings`, enable the calculator disguise, and choose a PIN. Select **Test Lock Screen Now**, type the PIN on the calculator and press `=`. Join with a synthetic partner vouch, open Community, try the safer-post warning, read **Learn** and **Support resources**, save two incidents in **Private evidence timeline**, review the guidance, and export the PDF. The resources page is public from the home page. The SafeNet.ai folder is not needed to run this path.

This is a hackathon prototype. The Fayda/selfie path is simulated; use only synthetic content. The PDF is a member-edited summary, not a legal finding, proof of authenticity, or an automatic police filing. Report generation sends only the selected text and metadata to FastAPI temporarily; the API returns a PDF in memory with `Cache-Control: no-store` and does not save it. Complaint wording should be reviewed with a qualified helper before use.

<!-- Documentation-only no-op; no runtime behavior changes. -->
