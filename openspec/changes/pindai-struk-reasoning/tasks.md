# Tasks

## 1. Settings

- [x] 1.1 `SCAN_REASONING_EFFORT`, `SCAN_TRY_TIMEOUT_MS`, `SCAN_BUDGET_MS` with ranges, defaults, and warnings. Unit tests: invalid limits, limits from settings, unknown and empty effort.
- [x] 1.2 Keep `reasoning_toggle` from kenari's model list. Unit test: model with a switch, and list not reachable.

## 2. Requests and answers

- [x] 2.1 Reasoning field per provider and model, and the token limit that goes with it. Unit tests: off by default, model with a switch, OpenCode has neither field.
- [x] 2.2 Refused setting: `low`, then nothing, remembered per model. Unit tests: refused setting, remembered, another 400 still stops the scan.
- [x] 2.3 Unit test: only reasoning came back is `garbled` and the next model is tried.
- [x] 2.5 Rest after a full timeout. Unit test: slow model.
- [x] 2.6 Lower starting quality for the photo; measure the size before and after.
- [x] 2.4 Log fields. Unit and db tests: diagnosis from the log, no message, reasoning, or key in any line.

## 3. Owner tools and texts

- [x] 3.1 `scan:try -- --each <file>`. Unit tests: compare models, no key or raw answer in the output.
- [x] 3.2 `.env.example`, README, AGENTS.md (the `scan:try` line), and the waiting text in the sheet.

## 4. Finish

- [x] 4.1 Run all CI gates (lint, typecheck, unit, db, build, budget, tokens, contrast, secrets, pins, migrations, audit, e2e in Asia/Jakarta and with `TZ=UTC`), update local notes, and write the owner steps: run `--each`, order `SCAN_CHAIN`, redeploy.
