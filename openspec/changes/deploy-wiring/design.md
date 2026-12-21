# Design

## Context

The server side is fixed and not editable from this repo: `05-app-deploy.sh` v2 in the `infra` repo accepts only `deploy <app> <sha40>` through a forced-command wrapper (deploy key restricted to app `kas`), generates the compose file (service `web`, container `kas`, `127.0.0.1:3003:3003`, healthcheck `/api/healthz`, secrets read-only at `/run/secrets`, app command `node --env-file=/run/secrets/app.env server.js`), splits the streamed env file (`MIGRATE_*` lines to `migrate.env`, the rest to `app.env`), runs a migration container from a second image before the swap, and aborts the deploy if it fails. This design only fixes the repo to match that contract. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:**
- The first real deploy works with no repo change.
- Migration credentials never reach the app container; the app image has no Prisma CLI.
- Every claim about the server is either tested from the repo or listed as a contract the owner confirms at the first deploy.

**Non-Goals:**
- Reproducing or simulating the server script in tests.
- Zero-downtime guarantees beyond what expand/contract gives.

## Decisions

1. **Remove `compose.yaml`.** It would drift from the server-generated file. Hardening flags (read-only, cap_drop, no-new-privileges, memory limit) are now the server's; the repo keeps only what it controls: non-root numeric `USER`, `PORT=3003`, no Prisma CLI, no secrets. The old compose test is replaced by Dockerfile and filesystem tests. Alternative rejected: keep it "as documentation" (it already drifted once).
2. **Dockerfile targets `runner` and `migrate`.** Rename the current final stage `run` to `runner`; add `migrate` on `node:24-alpine`, `USER 10001:10001`, copying only `prisma/`, `prisma.config.ts`, and a minimal `node_modules` containing the Prisma CLI. Default `CMD`: `node --env-file=/run/secrets/migrate.env node_modules/prisma/build/index.js migrate deploy` (path to be verified in the built image).
3. **Minimal Prisma install for `migrate`.** Generate a throwaway `package.json` at build time from the exact `prisma` version in the repo `package.json` plus the same `overrides`, then `npm install --omit=dev --ignore-scripts`. Rejected: `npm ci` of the whole lockfile (ships Next, React, Playwright; large Trivy surface) and moving `prisma` to `dependencies` (does not shrink the install). Trade-off: transitive dependencies of Prisma are not lockfile-pinned in this image; mitigated by the exact Prisma pin, the `effect` override, and Trivy on every build.
4. **`prisma.config.ts` reads only `MIGRATE_DATABASE_URL`.** No fallback to `DATABASE_URL`, so a migration can never run as the app role (and a missing secret fails fast). Local scripts and db tests already pass `MIGRATE_DATABASE_URL`.
5. **CI pushes two images.** Build both targets with `load: true`, scan both with Trivy (HIGH,CRITICAL, exit 1), then push `ghcr.io/<repo>:<sha>` and `ghcr.io/<repo>-migrate:<sha>`. A single job keeps "scan before any push" simple: no push step runs unless both scans passed.
6. **Backward-compatible migrations.** Rule: the previous app version must keep working on the new schema (add nullable/defaulted columns, new tables, backfill; contract steps such as drops in a later release). Enforced by `scripts/check-migrations.ts`, which scans `prisma/migrations/**/migration.sql` for `DROP COLUMN`, `DROP TABLE`, `RENAME`, `ALTER COLUMN ... TYPE`, and `SET NOT NULL`, and accepts them only after a `-- contract-ok: <reason>` comment. This is a deliberately small guard, not a proof; review remains the real control. Added as a CI gate and documented in AGENTS.md.
7. **Triggers.** CI: `pull_request` and `push` on `main` and `v3`; image push only for those two refs. Deploy: `workflow_run` of `ci` (branches `main`, `v3`, event `push`) and `workflow_dispatch` with input `sha`. `scripts/check-sha.mjs` validates `^[0-9a-f]{40}$` and is unit-tested and called by the workflow. Before contacting the server, the job checks both images exist (`docker buildx imagetools inspect`, logged in with `GITHUB_TOKEN`, `packages: read`). Dispatch runs only when `github.ref` is `refs/heads/main` or `refs/heads/v3`. The owner additionally restricts the `production` environment to those branches.
8. **Secrets stream.** One file from Infisical `prod` is piped to `ssh ... "deploy kas $SHA"`; the workflow never splits it and never prints it; the file is removed in an `always()` step. `DATABASE_URL` and `MIGRATE_DATABASE_URL` are the expected secrets.
9. **README interface section** replaces the local owner-tasks note: role creation order (`kas` owner, then `kas_app`), because the baseline migration only GRANTs to `kas_app` when it exists; Infisical secrets; GitHub `production` variables and secrets (names only); GHCR packages public or pullable by the server.

## Security impact

- Secrets and encryption: no change to what the server stores. Migration credentials are confined to the migrate container and its tmpfs file; the app image and `app.env` never contain `MIGRATE_*`.
- Privilege: the migration runs as the owner role, the app as `kas_app` (no superuser, no BYPASSRLS), preserving RLS `FORCE` semantics.
- Deploy surface: the single allowed SSH command shrinks to `deploy kas <sha40>`; SHA input is validated before use; `workflow_dispatch` is restricted by ref and by the environment's branch rule.
- Supply chain: both images scanned before push; the minimal Prisma install is the only non-lockfile dependency resolution and is covered by Trivy.

## Risks / Trade-offs

- [Server behavior (abort on failed migration, secret split, port mapping) cannot be tested here] → recorded as contract scenarios; the owner confirms them at the first deploy and the README lists what to check.
- [`check:migrations` is regex-based and bypassable] → it is a guard against accidents; PR review owns real compatibility.
- [Rollback leaves the new schema applied] → this is why migrations must be expand/contract; documented in AGENTS.md.
- [Prisma CLI path or `--env-file` behavior in the image differs from assumption] → verified by building and running the migrate image against a local Postgres in the tasks, not assumed.
- [Public repo and `workflow_dispatch`] → ref restriction plus environment protection; no secret is reachable without the OIDC identity bound to the environment.

## Migration Plan

Land on branch `deploy-wiring`, PR into `v3`. Owner completes the server steps from the README, then triggers the first deploy with `workflow_dispatch` for a known SHA. Rollback: dispatch the previous SHA (images already exist). Remove `compose.yaml` in the same PR so nothing refers to it.

## Open Questions

- None blocking. Exact `deploy` stdin protocol details are the server's; the workflow follows the contract in the proposal.
