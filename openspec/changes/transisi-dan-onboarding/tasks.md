# Tasks

Test names mention the requirement they cover.

## 1. Baseline and motion tokens

- [ ] 1.1 Extend the performance test to record the time until each screen's content is usable; add an account with 30 entries and one subscription; note the numbers of the current build. Verify the test prints them for all five screens.
- [ ] 1.2 Motion and skeleton tokens in `tokens.css`; scanner rejects literal durations elsewhere. Verify with scanner unit tests ("Literal duration outside tokens") and `npm run tokens`.

## 2. Frame and skeletons

- [ ] 2.1 Skeleton shapes and the five screen skeletons as server components, with hidden status text and `aria-busy`. Verify with render tests: one announced text, nothing focusable.
- [ ] 2.2 `Screen` component replacing the text gate; on-demand bodies for Catat and Riwayat, requested together with the app start; rescue link kept. Verify that the existing app-start tests pass and `npm run budget` is at or under 150 KiB on every route.
- [ ] 2.3 `loading.tsx` per screen and the route group for Catat. Verify end to end with a delayed server: own skeleton for each tab, title within 300 ms, quick taps, signed-out visitors still redirected.
- [ ] 2.4 End to end: frame visible with scripts blocked, no preparing text, background color on the first frame, title and tab bar in the same position, sign-in into Catat without a blank screen, axe on all five skeletons.

## 3. Data regions

- [ ] 3.1 Shared request limit for screen reads; failed state with "Coba lagi" in Riwayat, Ringkasan, Langganan. Verify with unit tests for the limit and end to end for "Data never answers" and "Retry".
- [ ] 3.2 Placeholder rows and cards in Riwayat, Ringkasan, Langganan, and the device list and reminder card in Profil. Verify end to end that no empty message appears before data, and that CLS is at most 0.1 for the empty and the filled account.

## 4. Entrance motion

- [ ] 4.1 Mount animation for bodies and stagger for lists, removed under reduced motion. Verify end to end: animated properties, durations, delays for 30 entries, no replay after saving, nothing running under reduced motion.

## 5. Guide

- [ ] 5.1 Seen state: pure helpers for `prefs.guideSeen`, device marker, retry at start and on reconnection, kept after "Hapus semua data". Verify with unit tests, including a version conflict with a category change and a second account on the device.
- [ ] 5.2 Guide sheet with four steps, four drawings, and the installation hint. Verify with component tests: titles, step text, at most 40 words, focus on the title, hint hidden in standalone mode.
- [ ] 5.3 Automatic opening on Catat and "Lihat panduan" in Profil; adapt the shared sign-up helper. Verify end to end: once, second device, skip, finish, Esc, interrupted, other screens, offline then online, reopened with focus returned.
- [ ] 5.4 Verify privacy end to end: no readable marker in request bodies or database columns. Axe, touch targets, and keyboard on every step.

## 6. Empty states

- [ ] 6.1 Shared empty state with drawings; Riwayat (month and search), Ringkasan, and Langganan with a single "Tambah langganan". Verify end to end for texts, single action, "Hapus pencarian", and a failed load that shows no empty text.
- [ ] 6.2 Invitation in Catat below the form. Verify end to end: shown for an empty month, form does not move, gone after saving, absent offline.

## 7. Closing

- [ ] 7.1 Run all CI gates (lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit, db, e2e with Jakarta and `TZ=UTC`, budget), compare performance with 1.1, update local notes, push, and stop for the owner to merge and verify.

## Workflow follow-up

- Archive after the earlier unarchived changes, when the owner asks for it.
