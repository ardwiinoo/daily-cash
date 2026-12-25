# Tasks

## 1. Installable app and titles

- [x] 1.1 Add `scripts/make-icons.ts` (zlib PNG writer, no dependency) and commit `public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `apple-touch-icon.png`. Verify with a unit test that each file is a valid PNG of its declared size.
- [x] 1.2 Add `src/app/manifest.ts`, the theme color and Apple touch icon in the layout, and per-route titles. Verify with unit tests named after "The app is installable" (manifest fields, icons exist, colors equal the token values read from `tokens.css`) and "Every screen has its own title".
- [x] 1.3 Add `icon` to the push notification in `public/sw.js` without adding a fetch handler. Verify the existing worker unit test and the "No fetch handler" scenario still pass.

## 2. Gentle edges

- [x] 2.1 Add `not-found.tsx`, `error.tsx`, and `global-error.tsx` in gentle Indonesian with a way back and no technical text. Verify with e2e named after "Errors speak gently": unknown address answers 404 with the page and a link to Catat; a forced render error shows "Coba lagi" and no error text; axe passes on both.
- [x] 2.2 Intercept tab changes while offline with the toast from the design. Verify with unit tests of the tab bar and an e2e named after "Offline limits are stated in the UI" (offline: toast and stay; back online: navigates).

## 3. Standing gates

- [x] 3.1 Add `tests/e2e/quality.spec.ts`: the axe matrix, target size, input size, zoom, reduced motion, keyboard flow, and the cache guard. Verify it runs green in Asia/Jakarta and with `TZ=UTC`, after fixing every offender it finds with tokens only.
- [x] 3.2 Add `tests/e2e/perf.spec.ts` with the phone profile, CLS and LCP on the main routes. Verify it passes locally on the production build and record the measured numbers in `docs/DECISIONS.md`; confirm `npm run budget` still passes for every route.

## 4. Closing

- [x] 4.1 Run lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit (Jakarta and UTC), db, e2e (Jakarta and UTC), budget. Verify all pass; add a README line on installing and on the quality gates.
- [x] 4.2 Push the branch, give the compare URL, and report. List for the owner: install the app on a phone once and check the icon and name. Stop for the owner to merge and verify.

## Workflow follow-up

- Archive all merged changes at the very end, then verify the main specs.
