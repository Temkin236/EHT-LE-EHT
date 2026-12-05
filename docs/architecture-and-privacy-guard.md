# Ehit Le Ehit — Architecture, Privacy Guard & Demo Runbook

## 1. Local Development & Demo Setup

### Database
Start PostgreSQL 16 via Docker Compose (make sure Docker Desktop / Docker Engine is running):
```bash
docker compose --env-file .env -f infra/docker-compose.yml up -d --wait db
cd services/api && .venv/bin/alembic upgrade head && .venv/bin/python -m app.db.seed_demo
```
To build and run the entire containerized stack (`db` + `api` + `web`) with Docker Compose:
```bash
docker compose --env-file .env -f infra/docker-compose.yml --profile full up -d --build
```
*(For offline/Docker-free local dev, override `DATABASE_URL=sqlite:///./ehit_dev.db` when running `uvicorn`.)*

### API Service (`services/api`)
1. Add your `GEMINI_API_KEY=` in `.env` (kept server-side only per `SD-3` and `SD-10`).
2. Start FastAPI:
   ```bash
   cd services/api
   .venv/bin/uvicorn app.main:app --reload --port 8000
   ```
   When `GEMINI_API_KEY` is empty, the moderation and companion services automatically use deterministic offline fallbacks so tests and UI demos remain functional without secrets.

### Web App (`apps/web`)
```bash
cd apps/web
npm run dev
```

---

## 2. Safe-by-Design & Gemini Boundary (`SD-1` – `SD-10`)

- **Traffic-Light Classification (`SD-1`)**:
  - **RED**: Raw Fayda test IDs/selfies (discarded immediately after computing HMAC-SHA256 `id_hash`), credentials, `GEMINI_API_KEY`, member abuse posts.
  - **AMBER**: Moderation queue items & audit logs (never expose handles or IDs to moderators/partner reviewers).
  - **GREEN**: Public crisis screen (`/crisis`), referral directory (`/referrals`), vetted guidance (`data/vetted/guidance.json`), and synthetic evaluation corpus (`data/synthetic/moderation_eval.json`).
- **Backend-Only Gemini (`SD-3`, `PR-4`)**:
  - `services/api/app/services/pii.py` strips Ethiopian phone numbers, emails, `@handles`, URLs, and self-identified names locally **before** calling `client.interactions.create(..., store=False)` on `gemini-3.8-flash`.
  - No member handle, verification record, or region band is ever included in Gemini prompts.
- **K-Anonymity (`FR-8.2`)**:
  - `GET /analytics/trends` suppresses any `(event_date, abuse_type, language, region_band)` cell with `< 10` distinct members.

---

## 3. Privacy Guard Notes (`PG-1` – `PG-10`)

- **Package & License (`Section 15.4`)**: `@mediapipe/tasks-vision` (`1.3.0`, **Apache-2.0**), WASM runtime bundled locally under `apps/web/public/mediapipe/wasm`.
- **On-Device Guarantee (`PG-1`, `PG-7`)**:
  - Opt-in and off by default.
  - Facial geometry vectors are encrypted in-browser using Web Crypto `AES-GCM` and stored solely in `localStorage`. Zero frames or landmarks leave the browser.
  - Active camera indicator badge displays whenever monitoring runs; `/crisis` and Quick Exit are never blocked (`PG-6`).
- **Known Limits (`15.4`)**:
  - Does not protect against physical coercion (someone forcing the member to unlock the device); stated plainly in Settings.
  - Pre-launch reliability checklist (`PG-10`): before claiming production accuracy, benchmark false-lock and false-unlock rates across diverse Ethiopian skin tones, headscarf/hijab framing, indoor dim lighting, and low-end 2 GB RAM Android Chrome browsers.

---

## 4. Verification Commands

- **Backend unit & acceptance criteria tests (`AC-1`–`AC-6`)**:
  ```bash
  cd services/api && .venv/bin/python -m unittest discover -s tests -t . -v
  ```
- **Per-language moderation & survivor-disclosure benchmark (`NFR-8`–`NFR-10`)**:
  ```bash
  services/api/.venv/bin/python tools/synthetic/evaluate_moderation.py
  ```
- **Frontend lint & Next.js production build**:
  ```bash
  cd apps/web && npm run lint && npm run build
  ```

