# Tasks

## 1. Form

- [x] 1.1 One `open` state and a small unfolding part with `aria-expanded`, `aria-controls`, and focus return. Unit tests: "Choices on Catat unfold in place" (one at a time, nothing typed is lost).
- [x] 1.2 Category row: first three plus "Semua"/"Tutup", the rest and "Kelola kategori" unfolded in the same grid; remove the sheet "Pilih kategori". Tests: "Catat fits one phone screen" (many categories, few taps).
- [x] 1.3 Date button with the three chips and the calendar. Tests: "Date chips and local dates" (yesterday in two taps), "The chosen date is visible on Catat" (all scenarios).
- [x] 1.4 Note button and field. Tests: "The note unfolds when needed" (all scenarios).
- [x] 1.5 Skeleton with the same folded rows. Test: loading does not move the form.

## 2. Tests and review

- [x] 2.1 Update the shared e2e helpers and the tests that use the old rows, without dropping any check.
- [x] 2.2 E2E: everything in view at 320x640, 360x740, and 390x844; keyboard; axe with each part unfolded; reduced motion.
- [x] 2.3 Review screenshots by eye at 320, 360, 390, and 1280 px, folded and unfolded.

## 3. Finish

- [x] 3.1 Run all CI gates (lint, typecheck, unit, db, build, budget, tokens, contrast, secrets, pins, migrations, audit, e2e in Asia/Jakarta and with `TZ=UTC`) and update local notes.
