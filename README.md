# Kas Harian v3

A PWA for tracking daily money. Next.js, TypeScript, Prisma, Postgres. Spec-driven with OpenSpec: behavior lives in `openspec/specs/` and in active changes under `openspec/changes/`. Rules for contributors and agents are in `AGENTS.md`.

## Commands

See the "Perintah" section of `AGENTS.md`. Typical loop: `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:unit`.

## Using the app (catat-riwayat)

- **Catat** (`/`): type the amount on the number pad, pick a category and a date, add an optional note, press Simpan. "Urungkan" in the toast undoes it for 6 seconds.
- **Riwayat** (`/riwayat`): one month at a time; search and filters look through all entries on the device (nothing about a search is sent to the server).
- **Offline**: entries are sealed on the device and queued; they are sent when the connection returns. Changing categories needs a connection.
- **Profil**: your name for the greeting, category settings, "Ekspor CSV" (a plain file made on the device; keep it somewhere safe), and "Impor CSV" (v2 or v3 files, with a preview and duplicate detection). "Pengingat harian" (Web Push, optional: needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in the server environment; generate a pair with `npm run vapid`).
- **Pindai struk** (optional, off by default): photograph a receipt on Catat and check the result before saving. This is the single exception to end-to-end encryption: with the user's consent the photo passes through our server's memory to an external AI provider. It is never stored or logged by us; the provider has its own rules.
- The server only holds ciphertext plus the entry date; categories, amounts, and notes are readable only on your devices.

## Deploy interface (owner steps)

Deploys go through one path: the `deploy` workflow runs `deploy kas <sha40>` over SSH as the restricted deploy user. The server script (`infra` repo, `05-app-deploy.sh`) generates the compose file, runs migrations from a second image, then swaps the container. This repo contains no compose file. No secret value belongs in this repository, in logs, or in PRs.

### 1. Database roles (before the first migration)

Create the roles in this order on the server's Postgres, then the database:

1. `kas`: owner role used only for migrations (no superuser, no BYPASSRLS).
2. `kas_app`: runtime role used by the app (no superuser, no BYPASSRLS).
3. Database `kas`, owned by `kas`.

Order matters: the baseline migration only issues its `GRANT`s to `kas_app` if that role already exists. If you created `kas_app` after the first migration, grant manually or re-create the database before the first deploy.

### 2. Infisical (project for kas, environment `prod`)

The pipeline streams ONE env file from Infisical to the server. The server writes lines starting with `MIGRATE_` to a migration-only file (deleted right after the migration) and everything else to the app file. Expected secrets:

- `DATABASE_URL`: connection string for role `kas_app`.
- `MIGRATE_DATABASE_URL`: connection string for the owner role `kas`.
- Receipt scanning, only if wanted: `SCAN_ENABLED=1`, `SCAN_CHAIN` (`provider=model` items separated by commas, tried in order; providers `opencode` and `kenari`), and `OPENCODE_API_KEY` and/or `KENARI_API_KEY`. Optional: `SCAN_DAILY_CAP` (25) and `SCAN_USER_DAILY_CAP` (3), `SCAN_TRY_TIMEOUT_MS` (20000), `SCAN_BUDGET_MS` (35000), and `SCAN_REASONING_EFFORT` (`none`; set but empty sends nothing). Try a chain locally first with `npm run scan:try -- <image>`, and compare all its models with `npm run scan:try -- --each <image>`. The reverse proxy must accept request bodies of 2 MB for `/api/scan`. To switch it off, remove `SCAN_ENABLED` and redeploy.

The app never receives `MIGRATE_*`. Add a machine identity with OIDC trust bound to this repository and the `production` environment.

### 3. GitHub environment `production`

Restrict the environment to the branches `v3` and `main` (`main` is still the v2 line until cutover; v3 deploys from `v3`). Names only, set the values yourself:

- Variables: `INFISICAL_IDENTITY_ID`, `INFISICAL_DOMAIN` (optional, defaults to `https://app.infisical.com`), `INFISICAL_PROJECT_SLUG`, `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_PUBLIC_HOST` (or `NEXT_PUBLIC_SITE_URL` as a full URL, which wins; used for the final health check).
- Secret: `DEPLOY_SSH_KEY` (the key for the deploy user, restricted to app `kas`).

### 4. Container registry (GHCR)

CI pushes `ghcr.io/<repo>:<sha>` (app) and `ghcr.io/<repo>-migrate:<sha>` (migrations). The packages must be public or pullable by the server.

### 5. Redeploy and rollback

Run the `deploy` workflow manually (`workflow_dispatch`) from `v3` or `main` with the `sha` input (40 lowercase hex). Both images for that SHA must already exist; otherwise the workflow stops before contacting the server.

### 6. Check at the first deploy

These behaviors belong to the server script and cannot be tested from this repo. Confirm them once:

- Lines starting with `MIGRATE_` reach only the migration container; the app container has none.
- The app is published only at `127.0.0.1:3003` and `GET /api/healthz` answers 200.
- If the migration fails, the deploy aborts and the previous container keeps running.
- If the new container is not healthy in time, the server rolls back.
- Caddy passes the `Host` header unchanged and appends the client IP as the last `X-Forwarded-For` entry (sign-in and sign-up rate limits and the `Origin` check depend on both).
- The container stays under its memory limit while people sign in (each sign-in hashes with about 19 MiB of memory, at most two at a time).

### 7. First invite (owner)

Sign-up needs an invite, and the app role cannot create the first one. After the first deploy with `auth-e2ee`, run this on your own machine:

```
npx tsx scripts/make-invite.ts
```

It prints a token once and one SQL statement that holds only the token's hash. Run that statement on the production database as the `kas` role (the migration owner, not `kas_app`). Then open `/daftar`, enter the token, and write down your 12 words: that account becomes the owner and can create further invites in the app (Profil). Nothing is written to disk by the script, and no new Infisical variable is needed.

Migrations must be backward compatible with the previous app version (expand/contract); see `AGENTS.md`.

## Installing and quality gates

On a phone, open the site and use "Add to Home screen" (Android Chrome) or Share, then "Add to Home Screen" (iOS Safari). The icons in `public/icons/` come from `npm run icons`; replace the PNGs (same names) to change them. The quality gates are `npm run budget` (initial JS per route), the axe sweeps and touch-target checks in `tests/e2e/quality.spec.ts`, and the throttled LCP/CLS checks in `tests/e2e/perf.spec.ts`.
