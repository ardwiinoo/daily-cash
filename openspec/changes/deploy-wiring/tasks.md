# Tasks

## 1. Remove the repo compose and fix pointers

- [x] 1.1 Delete `compose.yaml`; replace `tests/unit/compose.test.ts` with `tests/unit/image.test.ts` covering "Address binding" (`PORT=3003`, only `EXPOSE 3003`), "Container configuration check" (`runner` stage `USER 10001:10001`, `CMD ["node", "server.js"]`, no Prisma CLI, no `MIGRATE_`), "No compose file in the repo" (file absent, no tracked file mentions `compose.yaml` outside `openspec/changes/archive` and `docs`), and `.env.example` empty values; verify `npm run test:unit` is green.
- [x] 1.2 Update `AGENTS.md` Deploy section to the real contract (`deploy kas <sha>`, server-generated compose, secrets split by `MIGRATE_` prefix); verify no tracked file still says `app-deploy kas`.

## 2. Dockerfile targets and migration config

- [x] 2.1 Rename the final stage to `runner`; add the `migrate` target (non-root `10001:10001`, minimal Prisma install derived from the exact version in `package.json`, `prisma/`, `prisma.config.ts`, `CMD` using `--env-file=/run/secrets/migrate.env`); verify both `docker build --target runner` and `--target migrate` succeed and the CLI path in `CMD` exists in the built image.
- [x] 2.2 Remove the `DATABASE_URL` fallback from `prisma.config.ts`; unit test "Only the migration URL is used" (both set, only `DATABASE_URL` set); verify `npm run test:db` still green.
- [x] 2.3 Tests "Migrate target contents" (Dockerfile parse: `USER`, `CMD` with `migrate.env`, no `COPY` of `src/` or `.next/`) and "Migration applies on an empty database" (run the real migrate image or CLI against a local Postgres with roles `kas` then `kas_app`, assert tables and grants); verify the migrate container exits 0 and a second run is a no-op.
- [x] 2.4 Test "Migrate command fails loudly and safely": run the migrate command against an unreachable host with a synthetic password in the URL; assert non-zero exit and that the password is absent from stdout and stderr.

## 3. Migration safety guard

- [x] 3.1 `scripts/check-migrations.ts` and script `check:migrations`; unit tests "Destructive statement is rejected", "Marked contract step is allowed", "Existing migrations pass"; verify the guard exits 0 on the current repo.
- [x] 3.2 Add the expand/contract rule and the `check:migrations` command to `AGENTS.md`; verify by grep that the rule and command are present.

## 4. Workflows

- [x] 4.1 `scripts/check-sha.mjs` (exactly 40 lowercase hex) with unit test "Malformed SHA is rejected" (`abc`, uppercase, 41 chars) and an accepted case.
- [x] 4.2 CI workflow: triggers on `pull_request` and push to `main` and `v3`; add `check:migrations` gate; build `runner` and `migrate` without pushing, Trivy both, push both only on `main`/`v3`; update `tests/unit/workflows.test.ts` for "Trigger branches" and "Both images are scanned before any push".
- [x] 4.3 Deploy workflow: `workflow_run` for `main` and `v3`, `workflow_dispatch` with `sha` input, ref guard, SHA validation via `check-sha.mjs`, image-exists check for both images ("Missing image blocks redeploy"), SSH command `deploy kas $SHA` with env file on stdin, secret cleanup; update workflow tests for "Deploy command shape" and the absence of `app-deploy`/compose commands; verify `npm run test:unit` green.

## 5. Owner interface documentation

- [x] 5.1 Write the `README.md` deploy-interface section (role order `kas` then `kas_app`, Infisical `DATABASE_URL` and `MIGRATE_DATABASE_URL`, `production` environment variables and secrets by name, GHCR visibility, first-deploy checks for the server-contract scenarios); tests "README contract check" and "README holds no secrets" (`scan:secrets` exit 0).

## 6. Verification

- [x] 6.1 Run all gates locally (`check:pins`, `lint`, `typecheck`, `test:unit`, `test:db`, `tokens`, `contrast`, `scan:secrets`, `check:migrations`, `audit:high`, `build`, `budget`, `test:e2e` and with `TZ=UTC`); build both image targets; confirm no secret values in the diff; update local notes and prepare the report, flagging which scenarios are server contracts awaiting the first deploy.

## Workflow follow-up

- Open the PR to `v3`; confirm CI is green and both images build and pass Trivy there.
- Owner runs the server steps, restricts the `production` environment to `main` and `v3`, then performs the first deploy; archive this change after merge.
