## ADDED Requirements

### Requirement: Pipeline is organized in stages
The pipeline SHALL be organized as three stages in separate workflow files: `test` (all quality gates), `build` (build both images, scan both, push), and `deploy`. `ci` SHALL only orchestrate: it SHALL call `test`, then call `build` only after `test` succeeded. `deploy` SHALL remain a separate workflow that runs after `ci` succeeded on a push to `main` or `v3`, or manually with a SHA. Splitting SHALL NOT change which gates run, the push rule, or the deploy trigger.

#### Scenario: Build waits for test
- **WHEN** the `test` stage fails
- **THEN** the `build` stage does not run and no image is pushed

#### Scenario: Stage files exist and ci orchestrates
- **WHEN** the workflow files are inspected
- **THEN** `ci` has a `test` job and a `build` job that each call a reusable workflow, `build` needs `test`, and `ci` has no inline steps

#### Scenario: Deploy trigger is unchanged
- **WHEN** `ci` completes successfully on a push to `main` or `v3`
- **THEN** `deploy` starts for that SHA, exactly as before the split
