/*
 * Suman Home Appliances – File Upload Portal
 * REQUIREMENTS
 * - Concurrent users; each uploads 1 or many files in one submission.
 * - Allowed: all common image formats, PDF, DOC/DOCX, PPT/PPTX, XLS/XLSX (+ODF, CSV).
 *   Everything else (zip, archives, executables, macro-enabled Office) rejected.
 * - Minimal UI: land, pick files, enter name/phone, send. Very fast load.
 * - Languages: English (default), Bengali, Hindi.
 * - Business name: "Suman Home Appliances".
 * - Admin only (server side): download files, delete files, set global default and see each job and open jobs individually
 *   auto-delete timer, set custom timer per batch.
 * - Hosting: Vercel free hobby. Storage: Cloudflare R2 (free tier). Keep storage clean.
 * - Future: Common Services Center style services, appointments, user management.
 * - minimal foolfroof UI/UX and avoid n+1 queries, also admin can ondemand remove jobs and that will remove everything related to that particular job including the files
 */

# Suman Home Appliances – file upload portal

Customers open the site (QR code at the counter), pick files, type a name or phone
number and press Send. They get a 5-character pickup code. The shop downloads,
prints and deletes from `/admin`. Files delete themselves after the default timer
(24 h unless changed).

## How it works

```
Browser ─ POST /api/uploads/init ─▶ checks + Postgres rows (pending) ─▶ presigned PUT URLs
        ─ PUT each file straight to R2 (3 at a time, 3 retries, progress bars)
        ─ POST /api/uploads/complete ─▶ HEAD size + first 8 KB signature check ─▶ ready
Admin   ─ /admin ─▶ inbox (polls 15 s), preview, download, ZIP, timers, delete
Cleanup ─ Vercel Cron /api/cron/cleanup + lazy purge on admin and upload traffic
        + R2 lifecycle rule (90-day hard delete, abort stale multipart)
```

Files never pass through Vercel functions (4.5 MB body limit). Object keys are
`b/{batchId}/{fileId}`; the original filename lives only in Postgres.

## Code map

| Path | What |
|---|---|
| `app/[lang]/page.tsx` | Public page, static (ISR), `/` = English, `/bn`, `/hi` |
| `proxy.ts` | `/` → English or the language saved in the `lang` cookie |
| `components/UploadForm.tsx` | Picker, list, parallel uploads, Turnstile, confirmation |
| `app/api/uploads/{init,complete}` | Upload flow and server-side validation |
| `app/api/admin/*` | Login, inbox, batch actions, presigned GETs, settings |
| `app/admin/*` | Admin UI |
| `app/api/cron/cleanup` | Expiry job (needs `CRON_SECRET`) |
| `lib/filetypes.ts` | Allowlist + magic-byte checks (unit tested) |
| `lib/cleanup.ts` | Purge, throttled lazy purge, delete-a-job |
| `lib/db/schema.ts` | Drizzle schema; SQL in `drizzle/` |
| `lib/dicts.ts` | English / Bengali / Hindi strings |

## Setup

### 1. Cloudflare R2
1. Create a private bucket, e.g. `suman-uploads`. Do not enable public access.
2. Create an R2 API token with *Object Read & Write* on that bucket only.
3. CORS (without it every upload fails with "did not finish uploading"): edit
   `r2-cors.json` with every address the site is opened on (custom domain and
   `*.vercel.app`), then paste it into *Bucket → Settings → CORS policy*. `GET`
   is needed for the admin ZIP download. Add `http://localhost:3000` for local dev.
4. Lifecycle rules (*Bucket → Settings → Object lifecycle rules*):
   - Delete objects 90 days after upload (prefix `b/`).
   - Abort incomplete multipart uploads after 1 day.

### 2. Cloudflare Turnstile
Add a widget for your domain (mode: Managed). Copy the site key and secret.

### 3. Neon Postgres
Add Neon from the Vercel Marketplace (sets `DATABASE_URL`), then run the migration:

Against production, point the scripts at the pulled file (no `source`; values
with `&` break in the shell):

```bash
npx vercel env pull .env.production.local --environment=production
ENV_FILE=.env.production.local npm run db:migrate
ENV_FILE=.env.production.local npm run admin:create -- you@example.in
rm .env.production.local
```

Locally:

```bash
cp .env.example .env.local   # fill in values
npm install
npm run db:migrate
npm run admin:create -- you@example.in   # prompts for password, prints TOTP secret
```

Scan or type the TOTP secret into an authenticator app. Running the command again
resets the password and TOTP and signs out existing sessions.

### 4. Vercel
1. Import the project and set every variable from `.env.example`.
2. `vercel.json` runs the cleanup cron once a day at 03:00 UTC (08:30 IST),
   which works on Hobby. Lazy purges on admin page loads and new uploads (at most
   once per 5 min) delete expired jobs in between.
3. Note: Vercel Hobby is for non-commercial use only; a shop portal needs Pro.

### Local development
`npm run dev`. With `TURNSTILE_SECRET_KEY` empty the bot check is skipped outside
production. R2 and Postgres are real services even in development.

## Tests

```bash
npm test      # file signatures, filename sanitising, codes, formatting
npm run lint  # TypeScript
```

## Limits and defaults

Editable in *Admin → Settings*: default timer (1 h–90 days, optional apply to
existing jobs), 50 MB per file, 15 files and 200 MB per send. Hard-coded in
`lib/env.ts`: uploads stop at 97% of 10 GB, at most 2 GB in flight, 20 sends per
IP per hour, abandoned uploads purged after 1 h.

## Security notes

- Admin: email + password (scrypt) + TOTP with replay protection, 5 failures lock
  the account for 15 min, httpOnly/Secure/SameSite=Strict `__Host-` cookie,
  Origin check on every mutating request.
- Downloads are 60-second presigned URLs with `Content-Disposition: attachment`.
  Preview is offered only for raster images and PDF, never SVG.
- CSP allows `'unsafe-inline'` scripts so the public page stays static (nonces
  would make it dynamic). The only third-party script is Turnstile.
- Open legacy `.doc` / `.xls` / `.ppt` in Protected View.
- Customers send ID documents: keep the default timer short, and check your
  obligations under India's DPDP Act 2023.

## Before launch

- Native review of the Bengali and Hindi strings (`lib/dicts.ts`).
- Phase 3 from the plan: Playwright mobile flow, k6 load test, cleanup test with a
  fake clock, Lighthouse run.
