# Proposal

## Why

The product only works if people actually record spending. A gentle daily nudge at a time they choose is the cheapest way to keep the habit (PRD F18). The `reminders` and `push_subscriptions` tables exist since the foundation, but nothing uses them yet. Per decision D10 the server cannot know subscription due dates (end-to-end encryption), so this reminder is generic: it carries no data.

## What Changes

- **Daily reminder (F18):** in Profil, a "Pengingat harian" card: turn it on, choose the time and the days, enable it on this device (the browser asks permission only after a tap), and send a test.
- **Web Push:** the server sends one generic notification per user per day at the chosen local time ("Sudah mencatat hari ini? Satu menit cukup."). The text never contains amounts, names, or categories.
- **Scheduler:** an in-process timer on the single app instance, once a minute. It works through narrow `SECURITY DEFINER` database functions, claims each due reminder atomically (at most once per day), and skips the reminder when the user already has a record dated today (only the existing `occurred_on` metadata is looked at).
- **Service Worker, push only:** a small worker that shows the notification and opens the app on tap. It has no fetch handler and caches nothing (AGENTS rule: never pages, RSC, or `/api/*`).
- **Safety:** subscription endpoints must be `https` on a short allow-list of known push services (the server sends requests to them), at most 10 devices per user, expired endpoints (404/410) are removed, no endpoint or key is ever logged.
- **Switch-off by default:** without VAPID keys in the environment the app runs normally and the card says reminders are not active yet. The owner generates the keys and stores them in Infisical.

## Capabilities

### New Capabilities
- `reminders`: reminder settings, device subscriptions, the daily scheduler, the generic notification, and the test button.

### Modified Capabilities
(none. The existing `platform` requirements already cover RLS on `reminders` and `push_subscriptions`.)

## Out of scope

- Per-subscription or per-bill reminders (D10: the server does not know due dates; the tab badge covers it).
- Notifications that include any user data, or that depend on reading entry contents.
- Email or SMS, multiple reminders per day, snooze.
- Offline caching, install prompts, or other PWA polish (`poles`).

## Prerequisites

- `catat-riwayat` and `impor-csv` merged. For real delivery the owner adds `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` to Infisical `prod` (nothing is written to the repo or the server by this change).

## Impact

- **Server:** new routes `/api/reminders` and `/api/push` (subscribe, unsubscribe, test); one migration that only adds `SECURITY DEFINER` functions (backward compatible); a scheduler started from `instrumentation.ts`.
- **Dependency:** `web-push` pinned to an exact version (`npm audit` high must stay at 0; Trivy runs on both images).
- **Client:** a lazy card in Profil, a push-only `public/sw.js`.
- "Hapus semua data" also removes push subscriptions and resets the reminder; account deletion already cascades.
- Initial JS per route must stay at or under 150 KiB gzip; `/profil` is at 146.9 KiB, so the card is lazy.
