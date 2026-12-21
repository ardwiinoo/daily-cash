## Why

The v3 repo is empty: no app, database schema, CI, or deploy path exists. Every later change (`auth-e2ee`, `catat-riwayat`, ...) needs the same base, and the AGENTS.md rules (design tokens, RLS, JS budget, secret scanning) only mean something if they are enforced automatically from the first commit.

## What Changes

- Next.js + TypeScript app skeleton with `next`, `prisma`, `@prisma/client`, `@prisma/adapter-pg` pinned to exact versions; code split from the start so initial JS stays ≤ 150 KiB gzip per route.
- `GET /api/healthz` (no user data) and the app bound to `127.0.0.1` only.
- Postgres schema for all server tables (`users`, `sessions`, `vault`, `entries`, `reminders`, `push_subscriptions`, `invites`) with `FORCE` RLS and the policy `NULLIF(current_setting('app.user_id', true), '')::uuid`; a narrow `SECURITY DEFINER` function for session lookup. Tables hold only ciphertext and minimum metadata.
- Non-root, read-only Dockerfile, compose file, healthcheck; CI pipeline (lint, typecheck, unit, db, e2e, tokens, budget, scan:secrets, `npm audit`, Trivy) and CD to core-01 via `app-deploy kas <sha>` with secrets from Infisical (OIDC).
- Design tokens in `src/styles/tokens.css` (pastel palette, typography, spacing, radius, motion), a token scanner, and a color-contrast script.
- Base components: Button, Chip, Sheet, Toast, Field, bottom tab bar (five tabs), with no native `alert`/`confirm`.
- Fill the "Perintah" section of AGENTS.md with scripts that actually exist.

## Capabilities

### New Capabilities
- `platform`: service health, network binding, server data schema and RLS, CI gates, deploy path with no secret files on the server.
- `design-system`: design tokens, contrast and accessibility of base components, token enforcement by a scanner.

### Modified Capabilities
(none; `openspec/specs/` is empty)

## Impact

- Whole new repo layout: `src/`, `prisma/`, `Dockerfile`, `compose.yaml`, `.github/workflows/`, `scripts/`, `.env.example` (empty values), `package.json`.
- Edits AGENTS.md (Perintah section).
- Outside the repo: an Infisical project `kas`, DB `kas` via `newdb.sh`, a backup entry, and a Caddy `kas.conf` (done by the owner; see design).

## Out of scope

- Auth, real sessions, invites, crypto, vault/entries API, nonce-based CSP, and the Service Worker (change `auth-e2ee`). This change only provides the tables and the session-lookup function.
- Feature screens (record, history, subscriptions, summary), charts, offline queue, PWA/manifest (`poles`).
- Scheduler and Web Push (`pengingat`).

## Prerequisites

None. This change is a prerequisite for `auth-e2ee`, `catat-riwayat`, and `langganan-forecast`.
