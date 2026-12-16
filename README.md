# Aligarh Doctor Finder (Release 1)

Production-grade doctor discovery and clinic appointment booking platform for Aligarh, India.

## Architecture
- `packages/shared` (`@adf/shared`) — Zod schemas, TypeScript domain types, pure slot engine, policy engine, state machine, IST/UTC helpers, `.ics` generator.
- `apps/api` (`@adf/api`) — NestJS REST API (`/api/v1`, Swagger `/api/docs`), Drizzle ORM + PostgreSQL 16 (PostGIS, `pg_trgm`, `btree_gist` exclusion constraint, Row-Level Security, append-only `audit_logs`), Redis caching & rate limiting, BullMQ queues, S3/MinIO signed URLs.
- `apps/worker` (`@adf/worker`) — Standalone BullMQ consumer for hold expiry (`HELD -> EXPIRED`), 24h/2h reminders, post-visit review requests, and messaging dispatch.
- `apps/web` (`@adf/web`) — Next.js App Router (Tailwind CSS, `next-intl` `en`/`hi` with Noto Sans Devanagari, Leaflet + OpenStreetMap, PWA manifest + service worker, SEO schema.org + sitemap).
- `infra/` — Docker Compose stack + Dockerfiles + k6 concurrency/load test scripts.

---

## Deploying `apps/web` to Vercel Right Now
1. Push this repository to GitHub.
2. Import the repository in **Vercel**:
   - **Root Directory:** `apps/web`
   - **Framework Preset:** Next.js (auto-detected from `apps/web/vercel.json`)
3. Set Environment Variables in Vercel (when your backend API is live):
   - `NEXT_PUBLIC_API_URL=https://your-api-domain.com/api/v1`
   - `API_INTERNAL_URL=https://your-api-domain.com/api/v1`
   - `NEXT_PUBLIC_APP_URL=https://your-vercel-app.vercel.app`
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY=<your-turnstile-site-key>`
4. Note: Even before `NEXT_PUBLIC_API_URL` is connected, `apps/web` boots cleanly on Vercel in **Preview Catalog Mode** for public discovery, search, Leaflet maps, doctor/clinic profiles, SEO pages, Hindi/English switching, and emergency helplines.

---

## Running Full Stack Locally (Docker Compose)
1. Copy `.env.example` to `.env`.
2. Start PostgreSQL 16 (PostGIS + pg_trgm + btree_gist), Redis, and MinIO:
   ```bash
   docker compose -f infra/docker-compose.yml up -d postgres redis minio minio-init
   ```
3. Install packages, run migrations, and seed Aligarh data (6 specialties, 8 areas, 5 clinics, 20 doctors):
   ```bash
   pnpm install
   pnpm --filter @adf/shared build
   pnpm db:migrate
   pnpm db:seed
   ```
4. Start API, Worker, and Web:
   ```bash
   pnpm dev
   ```
   - Web: `http://localhost:3000/en` (or `/hi`)
   - API: `http://localhost:4000/api/v1`
   - OpenAPI Docs: `http://localhost:4000/api/docs`

## Demo Seed Accounts (Password: `Password@123`)
- **Platform Admin:** `admin@aligarhdoctorfinder.in`
- **Support Agent (masked phones):** `support@aligarhdoctorfinder.in`
- **Clinic Admin:** `clinic1@aligarhdoctorfinder.in`
- **Receptionist:** `desk1@aligarhdoctorfinder.in`
- **Doctor:** `doctor1@aligarhdoctorfinder.in`
- **Patient OTP:** Any 10-digit Indian mobile (returns `devOtpPreview` in non-production mock mode)

## Tests
- Unit tests (`@adf/shared` + `@adf/api`): `pnpm test:unit`
- DB integration + 200-way concurrency + RLS isolation (`DATABASE_URL` required):
  ```bash
  RUN_DB_TESTS=true pnpm test:integration
  ```
- Playwright E2E (mobile + desktop):
  ```bash
  pnpm --filter @adf/web test:e2e
  ```
- k6 200-concurrent-slot race test:
  ```bash
  k6 run -e DOCTOR_CLINIC_ID=<uuid> -e SLOT_START_UTC=<iso> infra/k6/booking-concurrency.js
  ```
