# Tasks

## 1. Pure logic

- [x] 1.1 Add `src/lib/domain/reminders.ts`: time and days validation, bitmask convention, due-window rule (local date, weekday, `[time, time+2h]`) and the fixed notification text. Verify with unit tests named after "Reminder settings belong to the user" and "One generic reminder per day" (also under `TZ=UTC`, including two time zones).
- [x] 1.2 Add the endpoint allow-list check (`https`, default port, allowed hosts, no IP literals or userinfo). Verify with unit tests named after "Devices subscribe only on a user action" (disallowed endpoint cases).

## 2. Database and server

- [x] 2.1 Add the additive migration with `claim_due_reminders`, `drop_push`, `push_ok` (`SECURITY DEFINER`, fixed `search_path`, `EXECUTE` for the application role only); `npm run check:migrations` passes without a contract marker. Verify with db tests: claim is atomic and once per day, skips when an entry is dated today, respects time zone, weekday, and the 2-hour window, and one user's rows never reach another.
- [x] 2.2 Add `src/lib/api/reminders.ts` and the routes (`/api/reminders`, `/api/push`, `/api/push/test`); extend "Hapus semua data" to remove subscriptions and reset the reminder; add the new routes to the IDOR test. Verify with db tests named after "Reminder settings belong to the user", "Devices subscribe only on a user action", "Test button", "Data removal covers reminders", including the 10-device limit and the test rate limit.
- [x] 2.3 Add `web-push` at an exact version, `src/lib/server/reminders.ts` (`runDueReminders` with injected clock and sender, 404/410 cleanup, no logging of endpoints or keys), and the timer in `src/instrumentation.ts` that starts only with the Node runtime and VAPID configured. Add `npm run vapid`. Verify with db tests named after "Dead devices are cleaned up", "The notification carries no user data" (captured log and payload), and "Reminders are optional infrastructure"; `npm run check:pins` and `npm run audit:high` pass.

## 3. Client

- [x] 3.1 Add `public/sw.js` (push and notificationclick only, no fetch handler, no caches) and confirm the Dockerfile copies `public/` into the runner image. Verify with a unit test of the worker's handlers and a build check that `/sw.js` is served and `.next/standalone` contains it.
- [x] 3.2 Add the lazy "Pengingat harian" card in Profil (toggle, time, days, enable this device, test, not-configured and permission-denied states, iOS note) in gentle Indonesian. Verify `npm run budget` keeps every route at or under 150 KiB and the card code is absent from the initial Profil chunks.
- [x] 3.3 Add `tests/e2e/pengingat.spec.ts`: settings persist after reload, not-configured note, validation messages, axe in each state, no Service Worker registered until a device is enabled. Verify it passes in Asia/Jakarta and with `TZ=UTC`.

## 4. Closing

- [x] 4.1 Run lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit (Jakarta and UTC), db, e2e (Jakarta and UTC), budget, and Trivy on both images (a dependency was added). Record decisions in `docs/DECISIONS.md` and add a short README note about the three variables (names only).
- [x] 4.2 Push the branch, give the compare URL, and report. List for the owner: generate keys with `npm run vapid`, add the three variables to Infisical `prod`, redeploy, enable on a phone, tap "Kirim tes". Stop for the owner to merge and verify.

## Workflow follow-up

- Archive the change at the very end, together with the other merged changes.
