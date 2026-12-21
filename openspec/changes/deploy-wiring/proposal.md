## Why

The deploy path shipped by `fondasi` does not match the real server contract (`infra` repo, `05-app-deploy.sh` v2): the workflow runs a command the forced-command wrapper rejects, the repo carries a `compose.yaml` the server never uses, secrets are modeled as a single stream while the server splits them by prefix, and nothing runs database migrations before the container swap. The first real deploy would fail, and migrations had no safe path to production.

## What Changes

- Deploy workflow runs `deploy kas <sha40>` over SSH (not `app-deploy kas <sha>`); one env file from Infisical `prod` is streamed over stdin.
- **BREAKING (repo layout)**: remove `compose.yaml` and its test. The server generates the compose file (service `web`, container `kas`, `127.0.0.1:3003:3003`, healthcheck, `/run/secrets` read-only, `node --env-file=/run/secrets/app.env server.js`). Fix every pointer to it.
- Dockerfile gains a `migrate` target (non-root UID 10001, Prisma CLI, `prisma/`, `prisma.config.ts`, no app code) whose `CMD` reads `/run/secrets/migrate.env`; the app target is named `runner`. `prisma.config.ts` takes only `MIGRATE_DATABASE_URL`.
- CI builds both targets, scans both with Trivy before any push, and pushes `ghcr.io/<repo>:<sha>` and `ghcr.io/<repo>-migrate:<sha>`.
- Migrations must be backward compatible (expand/contract) with the previous app version; a small CI check rejects destructive statements unless explicitly marked. Rule added to `AGENTS.md`.
- Branches: CI and deploy run for `v3` and `main`; `workflow_dispatch` with a validated `sha` input supports redeploy and rollback.
- `README.md` section documents the owner-side interface (roles, Infisical secrets, GitHub environment, GHCR visibility). No secrets.

## Capabilities

### New Capabilities
(none)

### Modified Capabilities
- `platform`: MODIFIES "Deploy with no secret files on the server" (command shape, no repo compose, secret stream) and "App binds to loopback only" (host port mapping is server-owned); ADDS requirements for migrations before the swap with separate credentials, abort-on-migration-failure, backward-compatible migrations, deploy trigger branches, and a documented owner interface.

## Impact

- Files: `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `Dockerfile`, `prisma.config.ts`, `compose.yaml` (deleted), `tests/unit/compose.test.ts` (replaced), `tests/unit/workflows.test.ts`, new `scripts/check-sha.mjs`, `scripts/check-migrations.ts`, `README.md`, `AGENTS.md`, `package.json` (scripts only).
- Outside the repo (owner): server steps, Infisical secrets, GitHub environment `production` branch restriction.

## Out of scope

- The server script itself, Caddy, DNS, backups, and the first real deploy (owner).
- Any app feature, schema change, or new migration.
- Cutover of `main` to v3 (the triggers keep `main` so the switch is a no-op).
- Verifying server behavior that cannot be tested from this repo (see design: contract items checked by the owner at first deploy).

## Prerequisites

- `fondasi` (archived; its `platform` spec is the base being modified).
