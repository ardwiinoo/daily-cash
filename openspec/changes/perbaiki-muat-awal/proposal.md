## Why

After signing up and signing in on production, the app can stay forever on the loading text with only the tab bar visible. It is unusable for the affected person, and reloading does not help.

The cause was reproduced in a browser against the production build, not inferred:

| Profile state | Observed today |
|---|---|
| Clean profile, new account without a vault | Works: the default vault is created and the Catat form appears |
| IndexedDB `kas-queue` left behind by app v2 | `NotFoundError` ("One of the specified object stores was not found"), loading forever, also after reload |
| Valid session but no key on the device | Endless redirect between `/masuk` and `/profil` (over 1,000 navigations in under a minute) while the loading text stays |
| Signed out while the server cannot be reached | Same endless redirect; the sign-in form can no longer be reached |
| `/api/vault` never answers | Loading forever |

The second row matches the report. App v2 and v3 both use the database name `kas-queue` at version 1, but v2 created only the store `ops` (key `entryId`) while v3 also needs `meta` (and `ops` keyed by `id`). The version is equal, so no upgrade runs, and the first access to `meta` throws inside an async function without error handling. That v2 ran on the reporter's device under the same address is still to be confirmed by the owner.

Ruled out: every JS and CSS chunk of the current build is served by production, and the CSP blocked nothing in the reproduction.

## What Changes

- The pending queue moves to a database name that no earlier version used. Pending v3 operations are carried over; a v2 database is recognised and left untouched.
- A valid session without a key ends that session and shows the sign-in form with an explanation, instead of redirecting forever.
- App start has a time limit per step and in total. Every failure ends on a screen with a clear reason and "Coba lagi".
- A failure to store the key after sign-up or sign-in is reported instead of leaving the button busy.
- Sign-in and sign-up land on Catat (`/`) instead of Profil.

## Out of Scope

Skeletons, transitions, onboarding, empty states, charts, and responsive layout (later changes). No recovery of unsent v2 entries. No server, API, or database change.

## Prerequisites

`auth-e2ee`, `catat-riwayat`, `cek-undangan`, and `salin-frasa` (all merged).

## Capabilities

### New Capabilities

- `app-start`: opening the signed-in app, its time limits, failure screens, and recovery from device state left by earlier versions or sign-outs.

### Modified Capabilities

None.

## Impact

- `src/components/app/AppProvider.tsx`, `src/components/app/AppShell.tsx`, new `src/lib/client/bootstrap.ts`, `src/lib/client/queue-store.ts`, `src/lib/client/libs.ts`, `src/lib/client/auth.ts`, the `/masuk` and `/daftar` screens, and tests.
- `/` and `/riwayat` sit right at the 150 KiB budget, so the start logic moves into the chunk that is already loaded on demand.
