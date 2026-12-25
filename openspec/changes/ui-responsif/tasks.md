# Tasks

Test names mention the requirement they cover. Each group ends with green lint, types, unit tests, token scan, contrast, and budget, and one commit.

## 1. Base: color, buttons, errors

- [x] 1.1 Denim as main color, neutral amount and keys, lavender only for categories; drawings, app icons, and theme color follow. Verify with `npm run contrast`, and a scan test for lavender.
- [x] 1.2 Button pressed and `busy`; field errors with focus on the first wrong field, in every form. Verify with component tests: slow save, repeated taps, stable width, missing amount.
- [x] 1.3 Tokens for rail, content widths, compact heights, and swipe; the two breakpoints with a test that no other one is used. Verify with `npm run tokens`.

## 2. Sheets

- [x] 2.1 Header, scrolling body, fixed actions, maximum height; move all sheets to it. Verify end to end at 360x740 that the main action of every sheet is visible.
- [x] 2.2 Drag down, flick, tap outside, closing animation, locked page behind. Verify end to end with touch events: 40%, 5%, scrolled content, two open sheets, focus return, layout shift 0, reduced motion.
- [x] 2.3 Question for unsaved input. Verify with component tests for each way of closing.
- [x] 2.4 On-screen keyboard. Verify end to end with a shrunken visible height.
- [x] 2.5 Centered dialog from 768 px. Verify end to end and with axe.

## 3. Layout

- [x] 3.1 Rail from 768 px from the same list. Verify end to end at all sizes: one navigation, order, badge, typed amount kept when the width changes.
- [x] 3.2 Content widths; two columns in Ringkasan and Riwayat; skeletons to match. Verify no sideways scrolling at six widths, focus order, layout shift at most 0.1.
- [x] 3.3 Catat in one screen. Verify end to end at 360x740 and 390x844, with 20 categories, and count the taps.
- [x] 3.4 Touch sizes and input text size. Verify by measuring every control at 360 px.

## 4. Category look

- [x] 4.1 Script and generated icon module with names, search words, and groups; pinned `lucide-static`; license notice. Verify that every icon has a name and search words, keys are unique, and `npm run audit:high` and `npm run check:pins` pass.
- [x] 4.2 Optional `icon` and `color`, defaults, unknown values kept. Verify with unit tests, including a vault with odd values, and that opening an old account sends no write.
- [x] 4.3 Badge in Catat, Riwayat, Ringkasan, Langganan, and pickers, loaded on demand. Verify with a failing icon download, screen reader names, contrast, and budget.
- [x] 4.4 Ring uses the chosen color. Verify with unit tests: same chosen color, free default colors, combined slice.

## 5. Category settings

- [x] 5.1 Rows, details sheet, icon and color chooser, archived section. Verify end to end: search "kopi" and "bensin", save, sign in on a second device, readable names absent from requests.
- [x] 5.2 `placeCategory`. Verify with unit tests: first, last, same place, other type untouched, repeated on a changed list.
- [x] 5.3 Dragging and keyboard on the handle. Verify end to end: one write per drop, scrolling at the edge, scrolling outside the handle, failed save, announcements.

## 6. Swipe in Riwayat

- [x] 6.1 Shared delete with undo; swipe with "Ubah" and "Hapus". Verify end to end with touch events: delete and undo, long swipe, vertical scroll, one open at a time, offline, keyboard stops, axe with an open row.

## 7. Balance projection

- [x] 7.1 `balanceHistory` and `project`. Verify with unit tests: due dates, day 31, yearly, skipped, paid, overdue, ended, negative, `TZ=UTC`.
- [x] 7.2 Chart in Langganan with 6 and 12 months, fixed value line, unknown balance. Verify end to end, with axe, and that Ringkasan is unchanged.
- [x] 7.3 Preview in the subscription sheet. Verify with component tests: per year, both lines, incomplete form, no request.

## 8. Way out and pictures

- [x] 8.1 "Keluar" on the unreadable-data screen. Verify end to end, with and without waiting entries.
- [x] 8.2 Screenshots of five screens in four states at four sizes; CI artifact, also on failure, in the existing test workflow. Look at all of them, in color and grayscale.

## 9. Closing

- [x] 9.1 Axe on every screen and sheet at 390 and 1280 px; frame rate of sheet drag, swipe, and sorting on the reference phone profile (at least 50 frames per second); LCP and layout shift compared with the previous release (Ringkasan filled: LCP 1652 ms, layout shift 0).
- [x] 9.2 All CI gates (lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit, db, e2e with Jakarta and `TZ=UTC`, budget), local notes, push, and stop for the owner to review the pictures, merge, and verify.

## Workflow follow-up

- Archive after `catat-riwayat`, `perbaiki-muat-awal`, and `grafik-beranimasi`, when the owner asks for it.
