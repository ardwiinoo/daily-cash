# Design

## Context

The repo is empty; architecture and rules live in AGENTS.md and the proposal. Flow: phone → Caddy (host) → `kas` container on `127.0.0.1:3003` → shared Postgres (DB `kas`). Next + React already weigh about 128 KiB gzip, so the 150 KiB budget demands code splitting from the first component. The Next/Prisma guides in `node_modules/next/dist/docs/` are read before writing related code (versions may differ from general knowledge).

## Goals / Non-Goals

**Goals:**
- Every CI gate in AGENTS.md exists, runs locally, and is green on the empty skeleton.
- Final schema + RLS for later changes, with no corrective migrations.
- End-to-end deploy with a placeholder page and `healthz`.

**Non-Goals:**
- Auth/crypto logic (only tables and the session-lookup function).
- Feature screens and PWA/Service Worker.

## Decisions

1. **Structure**: `src/lib/domain/*` (pure), `src/lib/api/*` (`Request -> Response`), `src/app/**/route.ts` as thin wrappers only, `src/components/*`, `src/styles/tokens.css`, `prisma/`, `scripts/`. Healthz follows the same pattern and serves as the example db test.
2. **Versions**: pick the latest stable `next` that passes `npm audit`, pin it exactly together with the three Prisma packages, and record it in DECISIONS.md. The pin check is a small CI script. Rejected: `^` ranges (Prisma's `latest` tag once pointed at a release candidate in v2).
3. **Schema via Prisma Migrate, RLS via raw SQL** in the same migration file (Prisma does not model RLS). Migrations run as a separate owner role; the app uses a role without superuser/BYPASSRLS. Each request runs in a transaction with `set_config('app.user_id', $1, true)`; policies use `NULLIF(...)` because after the transaction the value is an empty string, not NULL.
4. **`SECURITY DEFINER` function**: `find_session(token_hash)` returns `user_id` for an active session; `search_path` is pinned, `EXECUTE` revoked from PUBLIC and granted to the app role. Scheduler functions are deferred to `pengingat`.
5. **Size limits in the database** (`CHECK octet_length`): ciphertext ≤ 4096, vault ≤ 65536. The 50,000-entries-per-account limit is enforced in the API (`catat-riwayat`).
6. **Tokens**: one `tokens.css` of custom properties; `scripts/scan-tokens` (regex for hex, `\d+px`, `font-size`) over `src/**/*.{css,tsx,ts}` except `tokens.css`. The contrast script computes WCAG ratios from the same tokens (single source of truth) and runs in CI.
7. **Components**: plain React + CSS Modules using token variables; Sheet (native `<dialog>`: focus trap, Esc, focus restore) is lazy-loaded (`next/dynamic`) so it stays out of initial JS. A component gallery at `/galeri` (App Router treats `_` folders as private, so not `/_galeri`) is served only when `KAS_GALLERY=1` is set at runtime (dev/test) and returns 404 otherwise; used for axe and e2e.
8. **Budget**: `scripts/budget` reads the build manifest and computes gzip per route; threshold 150 KiB.
9. **Secret scanner**: a local pattern-based script (private keys, `DATABASE_URL` with password, common tokens) that never prints matched values, only file:line and kind. Rejected: gitleaks as the sole gate, to avoid a binary dependency; it may be added later.
10. **Tests**: unit (vitest), db (vitest + Postgres service in CI/local, synthetic DB), e2e (Playwright, `Asia/Jakarta`, `id-ID`, verified with `TZ=UTC`), axe via Playwright. Test names mention the requirement name.
11. **CI/CD**: one workflow: gates → build image → Trivy → push GHCR → deploy over SSH `app-deploy kas <sha>` (forced command) with secrets from Infisical (OIDC; subject uses the numeric repo ID) streamed to tmpfs. No other deploy path. Container logs are not printed in Actions.
12. **Container**: multi-stage, non-root (file owner = UID, not group), `read_only`, tmpfs for `/tmp` and cache, `mem_limit` about 320 MB (measured), `up -d --force-recreate`, healthcheck `/api/healthz`, port `127.0.0.1:3003:3003`.

## Security impact

- Data shape: the server has no readable columns; `entries` has only `occurred_on`, `key_version`, ciphertext. Later schema changes must go through a change and a table-shape test.
- `FORCE` RLS on the four user tables; `users`, `sessions`, `invites` are accessed only through narrow functions or a dedicated role (detailed in db tests). Tests: cross-user, no identity, reused connection, insert on behalf of another user.
- Client IP from the last `X-Forwarded-For` entry; loopback bind.
- Secrets: only an empty `.env.example`; tmpfs on the VPS; the secret scanner never prints values.
- Nonce-based CSP and the Service Worker are not part of this change; the skeleton must not add script `unsafe-inline` or cache `/api/*` in the meantime.

## Risks / Trade-offs

- [Skeleton already about 128 KiB] → Sheet and gallery are lazy-loaded; `budget` is green from day one.
- [Schema changes are costly once data exists] → the owner reviews the schema before merge (data shape); all columns follow the PRD.
- [Prisma does not know RLS, roles, or functions] → raw SQL in the migration + db tests that verify the catalog (`pg_policies`, `relforcerowsecurity`).
- [Deploy pipeline needs steps outside the repo] → owner tasks are listed in tasks; deploy is tested after that, not assumed.

## Migration Plan

Initial migration on the empty DB `kas`. App rollback: previous image via `app-deploy`; the initial migration has no data rollback (no data yet). The DB is created with `newdb.sh kas`, `db:kas` is added to the backup list, and the restore test is done by the owner.

## Open Questions

- Infisical project/role names and the numeric repo ID for the OIDC subject: filled in by the owner during the deploy task; does not change the specs.
