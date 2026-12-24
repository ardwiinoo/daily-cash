# Design

## Context

See proposal.md. The tables `reminders(user_id, enabled, time_local, days, last_sent_on)` and `push_subscriptions(id, user_id, endpoint unique, p256dh, auth, device_label, created_at, last_ok_at)` already exist with `FORCE` RLS; `users.tz` exists (default Asia/Jakarta). The application role sees only its own rows, so a scheduler that scans all users needs narrow `SECURITY DEFINER` functions, the same pattern as `find_session`. CSP is `default-src 'self'`, which already covers a same-origin worker. There is no `public/` folder and no Service Worker yet. The app runs as one instance (PRD section 6); the container is read-only with no secret files, so VAPID keys come in through the single env file streamed from Infisical.

## Goals / Non-Goals

**Goals:** a reliable once-a-day generic reminder; no user data on the wire or in logs; safe against abuse (SSRF, floods); testable with fake time and a fake sender; harmless when not configured.

**Non-Goals:** bill reminders, rich notifications, PWA install or offline (change `poles`).

## Decisions

1. **Library: `web-push`, pinned exactly.** Confirmed by the owner. It implements RFC 8291 payload encryption and RFC 8292 VAPID with audited primitives; writing it ourselves would break the rule against home-made crypto. The payload is fixed text, so only the push headers and encryption matter. Alternative rejected: own WebCrypto implementation.
2. **SSRF guard.** The server posts to a user-supplied URL, so the endpoint must be `https` with a default port and a host that matches an allow-list: `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com`, `*.notify.windows.com`. The check is a pure function used at subscribe time and again before every send. Alternative: block private IP ranges only (DNS tricks and rebinding make this weaker than an allow-list). Risk: an unlisted push service is refused; adding a host is a one-line change.
3. **Scheduler = pure core + thin timer.** `runDueReminders({pool, now, send})` in `src/lib/server/reminders.ts` takes the clock and the sender as arguments (testable with fake time and a fake sender). `instrumentation.ts` starts a 60-second `setInterval` only when the Node runtime is active and VAPID is configured. It never starts under tests unless asked.
4. **Atomic claim in the database.** `claim_due_reminders(p_now timestamptz)` is a `SECURITY DEFINER` function that, in one statement, selects reminders that are enabled, whose local date (from `users.tz`) is not `last_sent_on`, whose local weekday bit is set, whose local time is within `[time_local, time_local + 2h]`, then updates `last_sent_on` to the local date and returns the user ids and their subscriptions; the reminder is skipped (still marked) when an entry with `occurred_on` equal to the local date exists. Marking before sending gives at-most-once delivery: a crash can lose one reminder, never repeat it. `SKIP LOCKED` is used so two instances do not wait on each other. Alternative: send then mark (can double send after a crash).
5. **Cleanup through functions too.** `drop_push(p_id uuid)` and `push_ok(p_id uuid)` let the scheduler delete a dead subscription or stamp `last_ok_at` without an identity. Each changes one row by id. All new functions only add objects, so the migration is backward compatible; `EXECUTE` is granted to the application role only.
6. **Days bitmask:** bit 0 = Sunday … bit 6 = Saturday (default 127 = every day). The client and the function use the same convention; a unit test pins it.
7. **API:** `GET/PUT /api/reminders` (settings plus `configured` and `public_key`), `POST/DELETE /api/push` (subscribe, unsubscribe by endpoint), `POST /api/push/test`. All use the session cookie, the strict Origin check, the shared rate limiter, and are added to the IDOR test. Pure `Request -> Response` functions in `src/lib/api/reminders.ts`, wrapped by `route.ts`.
8. **Worker file:** `public/sw.js`, about 20 lines, `push` shows a notification from fixed text, `notificationclick` focuses or opens `/`. No fetch handler, no caches. Registered by the card only after the user taps. The Dockerfile must copy `public/` into the standalone image (checked during apply). The public key is returned by the API instead of a `NEXT_PUBLIC_` build variable, so one image works for every environment.
9. **Config:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` or `https:` contact chosen by the owner). A helper `npm run vapid` prints a new pair for the owner to run; the repo, tests, and reports never contain real keys. Tests generate throwaway keys in memory.
10. **Text** (fixed, gentle): title "Kas Harian", body "Sudah mencatat hari ini? Satu menit cukup."
11. **What cannot be tested in CI:** real delivery through a push service. Tests cover the logic with a fake sender and the HTTP layer with a synthetic allowed endpoint; the owner verifies one real notification on a phone (task 4.2).

## Risks / Trade-offs

- [Real push is not exercised by CI] → fake sender in tests plus a manual device check listed for the owner.
- [iOS only allows push for an installed home-screen app] → the card says so in plain words.
- [Allow-list excludes a rare browser] → refused with a clear message; one-line addition later.
- [At-most-once means a rare lost reminder] → acceptable for a nudge; chosen over double sending.
- [In-process timer stops when the container is down] → the 2-hour window avoids a late flood after restart; the reminder is simply missed that day.
- [New dependency] → exact pin, audit gate, Trivy on both images.
- [Entry-today check reads `occurred_on`] → existing minimum metadata, nothing new stored.

## Migration Plan

One additive migration (functions and grants), no table changes. Deploy order: merge, the pipeline runs the migration, the app starts without keys and shows "belum aktif". The owner then adds the three variables to Infisical `prod` and redeploys (`workflow_dispatch` with the SHA); no other server change. Rollback leaves the functions in place, which older versions ignore.
