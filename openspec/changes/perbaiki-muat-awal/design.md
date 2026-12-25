## Context

`AppProvider` starts the app in an async function inside `useEffect`: load the on-demand code, read the key, ask for the session, bind the queue, read or create the vault. Nothing catches an error, nothing has a time limit, and a missing key only calls `router.replace("/masuk")`. `/masuk` redirects a valid session back into the app, whose provider is still mounted or starts again, so the two redirect each other.

`kas-queue` version 1 has two shapes in the field:

| Written by | Stores |
|---|---|
| v2 | `ops` keyed by `entryId` |
| v3 so far | `ops` keyed by `id`, and `meta` (owner, vault copy) |

The end-to-end suite missed this because every test starts from an empty profile.

## Goals / Non-Goals

**Goals:** remove the causes; make any unknown cause end in a retry screen; cover each branch with a test.
**Non-Goals:** visual redesign of the loading state; migrating v2 data.

## Decisions

1. **New database name `kas-outbox`, version 1.** On first use, open `kas-queue`; if it has `meta`, move its operations, owner, and vault copy to `kas-outbox`, then clear the old v3 stores. If it has no `meta`, it is v2's: do nothing. If it does not exist, abort the upgrade so that no empty database is created. Write the new copy before clearing the old one; repeating an interrupted move is harmless because operations are keyed by entry id. If an operation with the same id is already in `kas-outbox`, the one with the newer `ts` wins.
   - Rejected: opening `kas-queue` at version 2 with an upgrade. After a rollback, or in a tab still running the old release, opening version 1 fails with `VersionError` and the app hangs there. It would also force a decision to delete v2 records.
   - Rejected: deleting `kas-queue`. It loses unsent entries.
2. **Start logic becomes `startApp(deps)` in `src/lib/client/bootstrap.ts`**, without React, returning `ready`, `sign-in`, or `stuck` with a step code. Dependencies (http, key loader, store, timers) are injected, so every branch gets a unit test. It is exported through `libs.ts`, so it stays out of the initial JavaScript. `AppProvider` guards the import itself.
3. **Time limits:** 10 s per request (the app stops waiting; a late answer is ignored), 5 s per storage step, 18 s overall, which leaves room for page load within the required 20 s. The overall limit also covers the import and lives in `AppProvider`. A result arriving after the limit is ignored. A request that times out counts as a network failure, which gives the existing fallback to the vault copy. A timed-out vault creation is safe to repeat: the server accepts version 0 only once, and a conflict leads to a fresh read.
4. **Step codes:** `kode`, `kunci`, `sesi`, `antrean`, `pengaturan`, `waktu`. Shown in small text ("Kode: antrean") so a person can report the problem without revealing anything.
5. **Missing key:** `POST /api/auth/logout`, then a full page load of `/masuk?alasan=kunci`. A full load drops the mounted provider. The query value is compared with a fixed constant and never rendered. `loadKey` errors are no longer turned into "no key".
   - Rejected: letting `/masuk` render for signed-in visitors. It leaves a session that nobody can use.
6. **No-script fallback:** the loading markup contains a plain `<a href="?">Coba lagi</a>` that a CSS animation reveals at 18 s. It is `visibility: hidden` until then, so it cannot be focused or announced early.
7. **"Coba lagi" reloads the page.** A failed dynamic import is remembered by the module loader, so retrying in place would fail again.
8. **`AuthOutcome` gains the reason `key_not_saved`.** `signUp` and `signIn` catch a failing `saveKey`. The unusable session is then ended on a best-effort basis; decision 5 covers the case where that fails.
9. **Landing on `/`:** the two forms and the two server redirects point to `/`. End-to-end helpers are adapted.

## Security impact

- A session is ended in one more case (valid session, no key). This only reduces access. A person with a cleared browser needs the phrase, which was already required to read any data.
- `kas-outbox` holds the same content as before: ciphertext, ids, dates, and the owner id. No plaintext, no key.
- Moved operations keep their owner, and the existing owner check still discards work of another account.
- Error texts are replaced by fixed codes.

## Risks / Trade-offs

- After a rollback, entries queued in `kas-outbox` wait there until the new release returns. They are not lost.
- A v2 queue stays on the device as unused ciphertext.
- On a very slow line, 20 s can end a start that would have succeeded. Retry continues with cached files.

## Resolved Questions

The owner approved all three: v2 leftovers stay untouched, sign-up and sign-in land on Catat, and a session without a key is ended automatically.

## Notes from implementation

- When the session request already failed for lack of a connection and a vault copy exists, the copy is used at once. Waiting for a second 10 s limit would run into the overall limit.
- If `kas-outbox` already belongs to another account, the old v3 queue is left where it is.
- Sign-out and account deletion now use a full page load. The provider kept the decrypted vault and the key in memory across a client-side navigation.
- Tests use `fake-indexeddb` (development only, exact version).
