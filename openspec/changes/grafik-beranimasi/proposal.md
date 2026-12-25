# Proposal

## Why

The charts in Ringkasan are drawn correctly but are static and hard to read. A person can see that one day stands out, but not which day or how much without opening a list, and the six-month chart has neither month labels nor a key for its two colors. Changing the month makes the shapes jump. Charts that draw themselves, answer to a finger, and move smoothly between months make the figures easier to follow.

The owner also asked, in the same change, for tidier screens (spacing, padding, alignment), for the app's own pickers instead of the browser's date, select, and filter controls, which look different on every device, and for the sentence in Profil about the server owner to be removed.

## What Changes

- Charts draw themselves once, when they first come into view: the ring sweeps round, bars rise from the base line, and the main figures count up. Under reduced motion everything shows its final state at once.
- Touching, hovering, or using the keyboard reads a value: a day, a month, or a category. The value appears in a fixed line above the bars or inside the ring, so nothing is covered by the finger and nothing moves.
- The daily and six-month charts get a fixed comfortable height, the highest value, day and month labels, and a key. Income and expenses also differ by pattern, not only by color.
- Changing the month moves bars and figures from the old values to the new ones. A category keeps its color from month to month instead of being colored by rank.
- Fix: before all entries are loaded, moving back to months outside the loaded range shows zeros or "Belum ada catatan di bulan ini." although nothing is known yet. A placeholder is shown until the data arrives.
- A month with income but no expenses gets one gentle message instead of an empty bar chart.
- The target progress bar fills in the same style, and the daily allowance counts up.
- Screens share one rhythm: the same title size, more room between sections than inside them, lists in one card with thin dividers, one month switcher, and clearly visible selected chips. The amounts in the summary cards no longer break in the middle.
- Own components replace native controls: date picker (calendar), choice list, time picker, switch, file button, and a "Filter" sheet in Riwayat with removable filter chips.
- Profil no longer says that the server owner could in theory send harmful code. The notes about encryption and a lost phrase stay.

Out of scope: new charts or figures; replacing the six-month bars with lines; a chart library; tablet and desktop layout, button feedback, and screenshots at four sizes (`ui-responsif`); dark mode; API, database, or vault changes.

Prerequisites: `ringkasan-target` and `transisi-dan-onboarding` (both merged).

## Capabilities

### New Capabilities

- `summary-charts`: how the charts of Ringkasan appear, move between months, and can be read by touch, pointer, keyboard, and screen reader.

- `form-controls`: how a person picks a date, a time, a choice, a filter, or a file with the app's own controls.

### Modified Capabilities

- `design-system`: "Motion respects user preference" gains an exception for charts, which may take 400–700 ms and draw a line; new requirement for one shared rhythm of spacing.
- `auth`: "Account screens in Indonesian" no longer requires the notice about the server owner.

## Impact

- Code: `src/components/app/Charts.tsx`, `charts.module.css`, `RingkasanBody.tsx`, `SkeletonParts.tsx`, new picker components in `src/components/`, all signed-in screens and their skeletons, `src/lib/domain/chart.ts` (geometry and tone assignment), `src/styles/tokens.css`.
- JavaScript: only on-demand code grows (Ringkasan, sheets). The initial JavaScript of every route stays as it is (143 KiB of 150).
- Privacy: no new request, no stored state. Everything is computed from entries already decrypted on the device.
- Dependencies: none added.
