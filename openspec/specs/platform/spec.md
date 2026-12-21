# platform Specification

## Purpose

Defines the foundation behavior of the Kas Harian service: health check, network binding, data shape and cross-user isolation in the database, CI quality gates, and deploy with no secret files on the server.

## Requirements

### Requirement: Health check
The system SHALL provide `GET /api/healthz` that answers 200 with JSON body `{"status":"ok"}` without a session and without exposing user data, and answers 503 when the database is unreachable.

#### Scenario: Healthy service
- **WHEN** a client calls `GET /api/healthz` with no cookie and the database is reachable
- **THEN** the response is 200 with `{"status":"ok"}`

#### Scenario: Database down
- **WHEN** a client calls `GET /api/healthz` while the database is unreachable
- **THEN** the response is 503 and the body contains no database error message or `DATABASE_URL`

### Requirement: App binds to loopback only
The system SHALL listen only on `127.0.0.1` on the host and SHALL use the last `X-Forwarded-For` entry as the client IP.

#### Scenario: Address binding
- **WHEN** the container runs with port 3003 published
- **THEN** the port mapping is to `127.0.0.1:3003` only, not `0.0.0.0`

#### Scenario: X-Forwarded-For chain
- **WHEN** a request carries `X-Forwarded-For: 1.1.1.1, 2.2.2.2`
- **THEN** the client IP used is `2.2.2.2`

### Requirement: Database stores only ciphertext and minimum metadata
The system SHALL store user content only as ciphertext. Columns of `entries` SHALL be exactly `id`, `user_id`, `occurred_on`, `ciphertext`, `key_version`, `created_at`, `updated_at`. There SHALL be no readable amount, category, note, name, or subscription column. `legacy_*` tables SHALL NOT exist.

#### Scenario: Shape of entries table
- **WHEN** the migrated schema is inspected
- **THEN** `entries` has exactly the columns above and `ciphertext` is binary with a limit of ≤ 4 KB

#### Scenario: Vault size limit
- **WHEN** a `vault` blob of 65,537 bytes is written
- **THEN** the database rejects the write (limit 64 KB)

### Requirement: Cross-user isolation with RLS
Every user-owned table (`entries`, `vault`, `reminders`, `push_subscriptions`) SHALL use `FORCE` RLS with the policy `NULLIF(current_setting('app.user_id', true), '')::uuid`. The application role SHALL NOT be superuser and SHALL NOT have `BYPASSRLS`. Cross-user access SHALL only go through narrow `SECURITY DEFINER` functions.

#### Scenario: User cannot see another user's rows
- **WHEN** a connection sets `app.user_id` to user A and reads `entries`
- **THEN** only A's rows are visible

#### Scenario: No identity
- **WHEN** a connection does not set `app.user_id`, or its value is an empty string
- **THEN** reads on all user tables return zero rows and writes are rejected

#### Scenario: Reused connection
- **WHEN** the same connection serves a transaction for A, then a next transaction that sets no identity
- **THEN** the second transaction sees none of A's rows

#### Scenario: Write on behalf of another user
- **WHEN** a connection with identity A inserts an `entries` row whose `user_id` is B
- **THEN** the insert is rejected

### Requirement: CI quality gates
The pipeline SHALL fail when any of these fails: lint, typecheck, unit tests, db tests (real Postgres), e2e tests, token scanner, JS budget (> 150 KiB gzip per route), secret scanner, `npm audit` with a high finding, or Trivy HIGH/CRITICAL on the image.

#### Scenario: Route exceeds budget
- **WHEN** a route's initial JS reaches 150 KiB + 1 byte gzip
- **THEN** the `budget` command exits non-zero and names that route

#### Scenario: Secret written in code
- **WHEN** a committed file contains a private-key pattern or a `DATABASE_URL` with a password
- **THEN** `scan:secrets` exits non-zero without printing the secret value

#### Scenario: High audit finding
- **WHEN** `npm audit` reports one high-severity finding
- **THEN** the audit gate fails

### Requirement: Core dependency versions pinned exactly
`package.json` SHALL list `next`, `prisma`, `@prisma/client`, and `@prisma/adapter-pg` with exact versions, without `^`, `~`, or tags.

#### Scenario: Pin check
- **WHEN** the pin check runs on a `package.json` containing `"next": "^16.0.0"`
- **THEN** the check fails and names `next`

### Requirement: Deploy with no secret files on the server
The system SHALL be deployed only through `app-deploy kas <sha>` by user `deployer`; secrets SHALL come from Infisical and be written to tmpfs by the pipeline. The container SHALL be non-root, `read_only`, `cap_drop ALL`, `no-new-privileges`, with a `/api/healthz` healthcheck. The repo SHALL contain only `.env.example` with empty values.

#### Scenario: Container configuration check
- **WHEN** a config test inspects `compose.yaml`
- **THEN** it has `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, a non-root user, and no secret values

#### Scenario: Healthy deploy
- **WHEN** the pipeline deploys a SHA that passed Trivy
- **THEN** the container is recreated, becomes healthy, and `GET /api/healthz` answers 200

#### Scenario: Failed deploy
- **WHEN** the new container is not healthy within the time limit
- **THEN** the deploy rolls back to the previous image and the pipeline fails
