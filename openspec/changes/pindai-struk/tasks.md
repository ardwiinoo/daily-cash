# Tasks

## 1. Pure logic

- [x] 1.1 `src/lib/domain/receipt.ts`: strict answer parser, amount, date, shop, and confidence rules. Unit tests: "Amount, date, and shop are checked" and "Model output is untrusted" (broken answer, not a receipt, instructions in the picture).
- [x] 1.2 `suggestCategory` with history and the small shop list. Unit tests: "Category is suggested on the device" (learned from history, tie, nothing known).

## 2. Quota in Postgres

- [x] 2.1 Additive migration and Prisma models: two tables, RLS, grants, `scan_take`, `scan_refund`, `scan_quota`. Update the schema and RLS tests. `check:migrations` passes.
- [x] 2.2 Db tests: "Shared and per-user daily limits" (50 at once gives 25, 10 at once by one user gives 3, no deadlock), "The day is a Jakarta day", "One scan counts once" (refund, refund after midnight, never below zero), "Counters hold no content and are isolated" (isolation, direct change refused, clean-up, delete all data, delete account).

## 3. Provider chain

- [x] 3.1 Settings and `SCAN_CHAIN` parser. Unit tests: "Ordered chain of models" (reading the variable, bad items), "Invalid settings", "Missing key", "Switched off".
- [x] 3.2 `ReceiptReader`, the OpenAI-compatible adapter, and the prompt. Tests with fake HTTP: success, 429, 5xx, timeout, unknown model, refused account, other 4xx, oversized and redirected answers.
- [x] 3.3 Rest times, kenari rate, and the chain loop with injected clock. Unit tests: "When to try the next model" and same provider first, our own mistake, time limit, attempt limit, "Failing models rest" (all scenarios).
- [x] 3.4 Model check at start and later repeat, without delaying the start. Tests: "Models are checked at start". Check that no model id is in `src/`.

## 4. API

- [x] 4.1 `POST /api/scan` and `GET /api/scan/quota`, error codes, body and magic-byte checks, slots, and the hourly limit. Db tests: "Scan request" (all scenarios), fallback counts once, all failed gives back; both routes in the IDOR test.
- [x] 4.2 "Receipts are never stored": marker test over all tables, log lines, and responses; keys never appear.

## 5. Device side

- [x] 5.1 Photo preparation and the scan call with cancel and time limit. Tests: "The photo is prepared on the device" (size, no EXIF, not an image).
- [x] 5.2 Consent in `vault.prefs` with version. Unit tests for storing, asking again, withdrawing, and unknown fields kept.

## 6. Screens

- [x] 6.1 "Pindai" in the type row, its skeleton shape, icon, and the enabled flag from the layout. E2E: "The entry point does not crowd Catat" at 320 and 360 px.
- [x] 6.2 Scan sheet: consent, choose with quota, reading, problem states. `FileButton` with `capture` and `disabled`. E2E: consent scenarios, quota shown and reduced, used up, quota cannot be read, offline, cancel, reduced motion.
- [x] 6.3 "Periksa hasil pindai" with the shared save flow (extract it from Catat so both use the same code). E2E: "Review before saving" (all scenarios), names stay on the device, device storage empty.
- [x] 6.4 Profil: lazy card with "Izinkan pindai struk" and the exception note. Tests: withdrawing, present and absent.
- [x] 6.5 Fake provider for e2e, axe on every state, and screenshots reviewed by eye at 320, 360, and desktop width.

## 7. Owner tools and documents

- [x] 7.1 `npm run scan:try`. Tests: missing settings, no key in the output.
- [x] 7.2 `.env.example` (empty values), README, AGENTS.md, and `openspec/config.yaml` (the single exception and the new variables).

## 8. Finish

- [ ] 8.1 [OWNER keys needed] Trial of the chosen models with invented receipts through `scan:try`; report which read correctly, how long they took, and record it in design.md. Without keys, report it as not done.
- [x] 8.2 Run all CI gates (lint, typecheck, unit, db, build, budget, tokens, contrast, secrets, pins, migrations, audit, e2e in Asia/Jakarta and with `TZ=UTC`), write the owner steps for the PR, and update local notes.
