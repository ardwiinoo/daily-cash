# Proposal

## Why

`ci.yml` holds two unrelated stages in one file: the quality gates (about 18 steps with a Postgres service) and the image build, scan, and push. Deploy is already separate. Reading a failed run means working out which stage a step belongs to. Splitting the pipeline into named stages (test, build, deploy) makes each stage readable on its own and shows up as a clear graph in the Actions UI.

## What Changes

- Move the `gates` job into a reusable workflow `test.yml` (`workflow_call`), stage name `test`.
- Move the `image` job into a reusable workflow `build.yml` (`workflow_call`), stage name `build`. It still builds both images, scans both with Trivy, and pushes only after both scans pass.
- `ci.yml` keeps its name `ci`, its triggers, and its concurrency group, and becomes a thin orchestrator: job `test` calls `test.yml`, job `build` calls `build.yml` and `needs: test`.
- `deploy.yml` is unchanged. It stays a separate workflow triggered by `workflow_run` of `ci` (and by `workflow_dispatch`), so the deploy stage keeps its own `production` environment and OIDC permissions.
- No behavior change: same gates, same order, same push rule, same deploy trigger.
- Update `tests/unit/workflows.test.ts` to read the stage files.

## Capabilities

### New Capabilities

### Modified Capabilities
- `platform`: adds a requirement that the pipeline is organized as separate test, build, and deploy stages with unchanged behavior.

## Impact

- `.github/workflows/ci.yml` (reduced), new `.github/workflows/test.yml` and `.github/workflows/build.yml`.
- `tests/unit/workflows.test.ts` (paths and job names).
- `AGENTS.md` Deploy section mentions the stage files in one line.
- Risk: the `workflow_run` trigger of `deploy` matches the workflow name `ci`, so that name must not change. The first real run on a PR is the only full verification (a reusable workflow call cannot be run locally).
