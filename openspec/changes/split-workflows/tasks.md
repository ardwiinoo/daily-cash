## 1. Stage files

- [x] 1.1 Create `.github/workflows/test.yml` with `on: workflow_call`, `permissions: contents: read`, and the steps of the current `gates` job unchanged (Postgres service, all gates, e2e twice, report upload on failure).
- [x] 1.2 Create `.github/workflows/build.yml` with `on: workflow_call`, `permissions: contents: read, packages: write`, and the steps of the current `image` job unchanged (build both targets with `load: true`, Trivy on both, push only when `PUSH` is true).
- [x] 1.3 Reduce `ci.yml` to triggers, concurrency, and two jobs: `test` (`uses: ./.github/workflows/test.yml`) and `build` (`uses: ./.github/workflows/build.yml`, `needs: test`, with `permissions: contents: read, packages: write`). Keep the name `ci`.

## 2. Tests

- [x] 2.1 Update `tests/unit/workflows.test.ts` to read `test.yml` and `build.yml` for gates and image steps (requirements "CI quality gates" and "Both images are scanned before any push" keep their assertions).
- [x] 2.2 Add tests for "Pipeline is organized in stages": `ci` has only `test` and `build` jobs that use the local stage files, `build` needs `test`, stage files declare only `workflow_call`, and `deploy` still triggers on `workflow_run` of `ci`.

## 3. Docs and verification

- [x] 3.1 Add one line to the AGENTS.md Deploy section naming the stage files.
- [ ] 3.2 Run `npm run test:unit`, `npm run lint`, and `npm run typecheck`; open the PR and confirm the Actions graph shows `test` then `build`, and that `deploy` still starts after a push to `v3` or `main`.
- [ ] 3.3 Owner: if branch protection names the old checks (`gates`, `image`), update them to the new check names.
