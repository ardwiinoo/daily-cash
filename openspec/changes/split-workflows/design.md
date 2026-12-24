## Context

Two jobs live in `ci.yml`: `gates` and `image` (`needs: gates`). `deploy.yml` triggers on `workflow_run` of the workflow named `ci`. A `workflow_run` trigger only fires for top-level workflows that were triggered by events, never for a reusable workflow called from another one.

## Decisions

- **Reusable workflows (`workflow_call`), not separate event-triggered workflows.** Separate workflows triggered by `workflow_run` lose the PR context and the `needs` ordering. With `workflow_call` the Actions graph shows `ci / test` then `ci / build`, `github.event_name`, `github.ref`, and `github.sha` keep the caller's values, and one run covers a PR.
- **`ci.yml` stays the entry point and keeps the name `ci`**, so `deploy`'s `workflow_run: workflows: [ci]` and any branch protection rule on the `ci` checks keep working. Triggers and the concurrency group stay in `ci.yml`.
- **Deploy stays its own workflow.** It needs different permissions (`id-token: write`), the `production` environment, and a manual entry point (`workflow_dispatch`), none of which fit a reusable stage called from `ci`.
- **Permissions are declared by the caller.** A called workflow cannot widen the caller's permissions, so `ci.yml` grants `contents: read` to `test` and `contents: read` plus `packages: write` to `build`, and each stage file repeats the same least-privilege block.
- **Required-check names change** from `gates` and `image` to `test / ...` and `build / ...` style names. If the repository has branch protection that names those checks, the owner updates it once after the first run.
- **Job ids inside the stage files** are `run` in both `test.yml` and `build.yml`, so checks read `ci / test / run` and `ci / build / run`. Cosmetic only.

## Risks

- Reusable workflow wiring cannot be run locally, so the first CI run on the PR is the verification. Static tests parse the YAML and assert structure.
- Name collisions: stage files must not themselves declare `on: push` or `pull_request`, otherwise they would run twice. A test asserts they only declare `workflow_call`.
