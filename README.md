# Kas Harian v3

A PWA for tracking daily money. Next.js, TypeScript, Prisma, Postgres. Spec-driven with OpenSpec: behavior lives in `openspec/specs/` and in active changes under `openspec/changes/`. Rules for contributors and agents are in `AGENTS.md`.

## Commands

See the "Perintah" section of `AGENTS.md`. Typical loop: `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test:unit`.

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

Migrations must be backward compatible with the previous app version (expand/contract); see `AGENTS.md`.
