## MODIFIED Requirements

### Requirement: App binds to loopback only
The system SHALL listen on the fixed port 3003 inside its container, SHALL be published on the host only at `127.0.0.1:3003` by the server-generated compose, and SHALL use the last `X-Forwarded-For` entry as the client IP. The repository SHALL NOT define the host port mapping.

#### Scenario: Address binding
- **WHEN** the `runner` stage of the Dockerfile is inspected
- **THEN** it sets `PORT=3003` and exposes only port 3003
- **AND** the repository contains no `compose.yaml` that could publish another address

#### Scenario: X-Forwarded-For chain
- **WHEN** a request carries `X-Forwarded-For: 1.1.1.1, 2.2.2.2`
- **THEN** the client IP used is `2.2.2.2`

### Requirement: Deploy with no secret files on the server
The system SHALL be deployed only by the pipeline running `deploy kas <sha40>` over SSH as the restricted deploy user, streaming a single env file from Infisical `prod` on stdin. The server writes `MIGRATE_*` lines to a migration-only file and the rest to the app file. The repo SHALL contain no compose file and only `.env.example` with empty values. The runtime image SHALL run as a non-root numeric user.

#### Scenario: Deploy command shape
- **WHEN** the deploy workflow is inspected
- **THEN** its SSH command is exactly `deploy kas $SHA` with the env file on stdin
- **AND** it contains no `app-deploy`, `docker compose`, `scp`, or `rsync`

#### Scenario: Container configuration check
- **WHEN** the Dockerfile is inspected
- **THEN** the `runner` stage ends with a numeric non-root `USER 10001:10001` and `CMD ["node", "server.js"]`
- **AND** the `runner` stage contains no Prisma CLI and receives no `MIGRATE_*` variable

#### Scenario: No compose file in the repo
- **WHEN** the repository tree is checked
- **THEN** `compose.yaml` does not exist and no tracked file instructs users to run it

#### Scenario: Healthy deploy
- **WHEN** the pipeline deploys a SHA whose images passed Trivy
- **THEN** the server swaps the container, it becomes healthy, and `GET /api/healthz` through the public address answers 200

#### Scenario: Failed deploy
- **WHEN** the new container is not healthy within the server's time limit
- **THEN** the server rolls back to the previous container and the pipeline fails (server contract, confirmed by the owner at the first deploy)

## ADDED Requirements

### Requirement: Migrations run before the swap with separate credentials
The system SHALL ship a second image from the Dockerfile target `migrate` (non-root UID 10001, Prisma CLI, `prisma/`, `prisma.config.ts`, no app code) whose default command applies migrations using only `MIGRATE_DATABASE_URL` read from `/run/secrets/migrate.env`. The app image SHALL NOT contain migration credentials or the Prisma CLI.

#### Scenario: Migrate target contents
- **WHEN** the Dockerfile `migrate` target is inspected
- **THEN** it runs as `USER 10001:10001`, its `CMD` runs `prisma migrate deploy` with `--env-file=/run/secrets/migrate.env`, and it copies no `src/` or `.next/`

#### Scenario: Only the migration URL is used
- **WHEN** `prisma.config.ts` is evaluated with both `DATABASE_URL` and `MIGRATE_DATABASE_URL` set
- **THEN** the datasource URL is the value of `MIGRATE_DATABASE_URL`
- **AND** with only `DATABASE_URL` set, the datasource URL is empty (no fallback to the app role)

#### Scenario: Migration applies on an empty database
- **WHEN** the migrate command runs against an empty database as the owner role with the app role already created
- **THEN** all migrations apply and the app role holds the grants from the baseline migration

#### Scenario: Both images are scanned before any push
- **WHEN** the CI workflow is inspected
- **THEN** both the app and the migrate image are built without pushing, each is scanned by Trivy at HIGH,CRITICAL with a non-zero exit code, and only then are `ghcr.io/<repo>:<sha>` and `ghcr.io/<repo>-migrate:<sha>` pushed

### Requirement: A failed migration aborts the deploy
A failed migration SHALL make the migrate command exit non-zero without printing connection strings, and the server SHALL then abort the deploy leaving the previous container running.

#### Scenario: Migrate command fails loudly and safely
- **WHEN** the migrate command runs with an unreachable database and a URL containing a password
- **THEN** it exits non-zero
- **AND** its output does not contain the password

#### Scenario: Old version keeps running
- **WHEN** the migration step exits non-zero during a deploy
- **THEN** the server does not swap the container and the previous version keeps serving (server contract, confirmed by the owner at the first deploy)

### Requirement: Migrations are backward compatible
Every migration SHALL be backward compatible with the previous app version (expand/contract), because the old container runs during the migration and a rollback leaves the new schema applied. Destructive statements SHALL be rejected by CI unless the migration carries an explicit `-- contract-ok: <reason>` marker.

#### Scenario: Destructive statement is rejected
- **WHEN** a migration contains `DROP COLUMN`, `DROP TABLE`, `RENAME`, `ALTER COLUMN ... TYPE`, or `SET NOT NULL`
- **THEN** `check:migrations` exits non-zero and names the file and line

#### Scenario: Marked contract step is allowed
- **WHEN** the same statement is preceded by `-- contract-ok: column unused since release 1.2`
- **THEN** `check:migrations` accepts it

#### Scenario: Existing migrations pass
- **WHEN** `check:migrations` runs on the repository
- **THEN** it exits 0

### Requirement: Deploy triggers follow the branch policy
CI SHALL run on pull requests and on pushes to `v3` and `main` and push images only for those branches. The deploy workflow SHALL run after a successful CI push on `v3` or `main` and on `workflow_dispatch` with a `sha` input, which SHALL be exactly 40 lowercase hex characters and SHALL name a SHA whose two images already exist.

#### Scenario: Trigger branches
- **WHEN** the workflow files are inspected
- **THEN** CI triggers on pushes to `main` and `v3` and on pull requests
- **AND** deploy triggers on `workflow_run` of `ci` for `main` and `v3` and on `workflow_dispatch`

#### Scenario: Malformed SHA is rejected
- **WHEN** the SHA validator receives `abc`, an uppercase hex string, or 41 hex characters
- **THEN** it exits non-zero and the deploy does not start

#### Scenario: Missing image blocks redeploy
- **WHEN** a manual redeploy names a SHA for which either image does not exist in GHCR
- **THEN** the workflow stops before contacting the server

### Requirement: Owner interface is documented
`README.md` SHALL document, without any secret value, the owner steps for the deploy interface: roles `kas` (owner, migrations) and `kas_app` (runtime) created in that order before the first migration, the Infisical secret names `DATABASE_URL` and `MIGRATE_DATABASE_URL`, the GitHub `production` environment variables and secrets, and that GHCR packages must be public or pullable by the server.

#### Scenario: README contract check
- **WHEN** a test reads `README.md`
- **THEN** it mentions `kas` before `kas_app`, `DATABASE_URL`, `MIGRATE_DATABASE_URL`, the `production` environment, and GHCR visibility

#### Scenario: README holds no secrets
- **WHEN** `scan:secrets` runs on the repository
- **THEN** it exits 0
