# Tasks

## 1. Parser and planner (pure)

- [ ] 1.1 Add `src/lib/domain/import-csv.ts`: CSV parser (BOM, quotes, CRLF/LF, embedded newlines), header matching by name, limits (5 MiB, 50.000 rows). Verify with unit tests named after "Import reads v2 and v3 CSV files", including the export's own output and the v2 sample header.
- [ ] 1.2 Row validation, note cut, formula-guard removal. Verify with unit tests named after "Each row is validated and invalid rows are reported" and "Formula guards from export are removed on import", including a `buildCsv` round trip.
- [ ] 1.3 Category mapping (case-insensitive, new types, cap of 30, "Lainnya") and duplicate planning (derived id, fingerprint multiset, unreadable count). Verify with unit tests named after "Categories are mapped by name" and "Duplicates are not imported twice" (also under `TZ=UTC`).

## 2. Client layer

- [ ] 2.1 Add `src/lib/client/import.ts`: derive entry ids, load existing entries, create categories with `mutateVault`, seal and enqueue in chunks with progress, account cap check. Verify with db tests against real handlers: "Imported rows are real records" (appears in loaded entries, nothing readable in the database dump, account limit, subscription row), "Duplicates are not imported twice" (same file twice, two accounts), "Progress and interruptions are safe" (resume after a dropped connection).

## 3. UI

- [ ] 3.1 Add the lazy `ImportSheet` (choose, preview, saving, done, error) and an "Impor CSV" entry on Profil; Indonesian copy including the v2 subscription notice. Verify that `npm run budget` keeps every route at or under 150 KiB and the import code is absent from the initial Profil chunks.
- [ ] 3.2 Add `tests/e2e/impor.spec.ts` with synthetic fixtures (v2 sample, v3 export, invalid rows, duplicates, new categories, offline start). Verify the spec passes in Asia/Jakarta and with `TZ=UTC`, that imported rows show in Riwayat and Ringkasan, that axe passes in each state, and that a database dump holds no amount, category, or note.

## 4. Closing

- [ ] 4.1 Run lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit (Jakarta and UTC), db, e2e (Jakarta and UTC), budget. Verify all pass; record decisions in `docs/DECISIONS.md`, and add a short README line.
- [ ] 4.2 Push the branch, give the compare URL, and report. Stop for the owner to merge and verify.

## Workflow follow-up

- Archive the change at the very end, together with the other merged changes.
