# Tasks

Test names mention the requirement they cover.

## 1. Baseline and geometry

- [x] 1.1 Record frame rate, layout shift, and time to usable content of the current Ringkasan with 31 days and 6 categories; note the numbers.
  - Before (previous change, filled account): LCP 1540 ms, usable 1031 ms, layout shift 0. The old charts did not move, so there is no earlier frame rate.
- [x] 1.2 Prototype the masked ring and 31 shifted bars; measure on the reference profile and choose per design (mask or fading slices). Verify at least 55 frames per second.
  - Masked ring kept. Entrance 57 to 60 fps. Month change (ring, bars, and figures together) 57 fps, with one of four runs at 53.9. The standing test fails below 30 so that a slow CI machine does not raise false alarms.
- [x] 1.3 Pure functions in `src/lib/domain/chart.ts`: bar offsets with the 2 px minimum, delays that share 300 ms, nearest slot for a position, tone per category. Verify with unit tests: 28 to 31 days, zero, one large and one small amount, rank change, collision, combined slice.
- [x] 1.4 Tokens for chart height, durations, and spread; `design-system` scenario "Chart duration". Verify with unit tests, `npm run tokens`, and `npm run contrast`.

## 2. Bars

- [x] 2.1 Daily chart: fixed height, highest amount, day labels, base line. Verify end to end at 320, 390, and 1280 px: no overlap, same height, true outlines.
- [x] 2.2 Six-month chart: month labels, key, hatching. Verify end to end the same way, and look at a grayscale screenshot.
- [x] 2.3 Reading values by tap, drag, hover, and keyboard with the fixed line. Verify end to end: tap, drag, vertical scroll from the chart, arrows, Home, End, Esc, announced text, no layout shift.

## 3. Ring

- [x] 3.1 Tone per category and sweep. Verify that colors stay the same between two months end to end.
- [x] 3.2 Selection from slice and legend, details inside the ring. Verify end to end: select, deselect, Esc, long name at 320 px, touch size.

## 4. Motion

- [x] 4.1 Seen hook and entrances. Verify end to end: below the fold, scrolled back, same figures again, total duration; unit test for a browser without the observer.
- [x] 4.2 Counting figures. Verify with unit tests (exact end, one accessible amount, reduced motion, hidden tab) and end to end for no shift.
- [x] 4.3 Target bars and daily allowance. Verify name, value, and 105% with component tests.
- [x] 4.4 Month change. Verify end to end: previous month, quick taps, 31 to 30 days, selection cleared. Reduced motion: nothing runs on opening or on a month change.

## 5. States

- [x] 5.1 Track the loaded range; placeholder, error, and offline for unknown months. Verify end to end with a delayed and a failing server that no empty message or zero appears.
- [x] 5.2 One message for a month with only income; skeleton matches the new chart sizes. Verify end to end, with layout shift 0 when data arrives.

## 6. Tidier screens and own pickers (added at the owner's request)

- [x] 6.1 Base: month switcher, icons, visible selected chips, disabled quiet buttons, section and card rhythm, one title size. Verify with `npm run contrast` including the new pairs.
- [x] 6.2 Choice list and calendar with keyboard, limits, and clearing. Verify with component tests and unit tests of the calendar grid (leap year, month starting on Sunday).
- [x] 6.3 Time picker, switch, and file button. Verify with component tests and end to end in Profil.
- [x] 6.4 Replace every native select, date, and time control; filter sheet with removable chips in Riwayat. Verify end to end, and by a scan that none remains in `src`.
- [x] 6.5 Apply the rhythm to Catat, Riwayat, Ringkasan, Langganan, Profil, and all sheets; skeletons to match. Verify end to end: no amount breaks at 320 px, layout shift at most 0.1, axe.
- [x] 6.6 Remove the sentence about the server owner from Profil; adapt its test.

## 7. Closing

- [x] 7.1 Axe with nothing selected, with all three selections, and in empty states; no chart code requested by other screens; frame rate and layout shift compared with 1.1.
- [x] 7.2 Look at screenshots at 320, 390, 768, and 1280 px, in color and grayscale.
- [x] 7.3 Run all CI gates (lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit, db, e2e with Jakarta and `TZ=UTC`, budget), update local notes, push, and stop for the owner to merge and verify.

## Workflow follow-up

- Archive after `auth-e2ee`, `cek-undangan`, `salin-frasa`, and `transisi-dan-onboarding`, when the owner asks for it.
