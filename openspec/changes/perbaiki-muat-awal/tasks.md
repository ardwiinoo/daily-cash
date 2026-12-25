## 1. Device storage

- [x] 1.1 `queue-store.ts`: database `kas-outbox`, one-time move from a v3-shaped `kas-queue`, v2 shape left untouched, no empty `kas-queue` created. Verify with unit tests on real IndexedDB semantics (absent, v2 shape, v3 shape with pending work, interrupted move).

## 2. App start

- [x] 2.1 `bootstrap.ts` with `startApp(deps)`, per-step limits, and step codes. Unit tests for each step throwing, each step never finishing, 401, server error, unreadable vault, missing vault, copy fallback, and no key. Test names name the requirement.
- [x] 2.2 `AppProvider`: use `startApp`, guard the import, overall 20 s limit, ignore late results. `AppShell`: error screen with "Coba lagi" and code. Unit tests including `RAHASIA-uji` not on screen or in the console.
- [x] 2.3 No-script fallback link in the loading markup. End-to-end test with scripts blocked.

## 3. Sign-in paths

- [x] 3.1 Missing key: end the session, full load of `/masuk?alasan=kunci`, message on the form; key read error goes to the error screen.
- [x] 3.2 `key_not_saved` in `auth.ts`, `SignUpFlow`, and `SignInForm`, with unit tests.
- [x] 3.3 Land on `/` after sign-up, sign-in, and for signed-in visitors of `/masuk` and `/daftar`; adapt the end-to-end helpers.

## 4. End-to-end

- [x] 4.1 New account: sign up, phrase check, Catat form visible, vault version 1; sign in on a clean profile, Catat form visible.
- [x] 4.2 v2 `kas-queue` seeded before sign-in; v3 `kas-queue` with one pending entry; key removed, with a navigation count; sign-out while the server is unreachable; vault request never answering, then retry. Axe on the error screen and on the sign-in form with the message.

## 5. Closing

- [x] 5.1 Run all CI gates (lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit, db, e2e with Jakarta and `TZ=UTC`, budget); update local notes; put the root-cause table in the PR text; push and stop for the owner to merge and verify.
