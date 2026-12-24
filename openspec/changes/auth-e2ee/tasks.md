## 1. Pure crypto and phrase (client, no UI)

- [x] 1.1 Pin `@scure/bip39` and `@noble/hashes` exactly; add them to the pin check; read their current docs and note any API difference in `docs/DECISIONS.md`.
- [x] 1.2 `src/lib/crypto/phrase.ts`: generate (16 bytes from `getRandomValues`), validate (12 words, list, checksum), entropy decode, word normalization. Tests: "Recovery phrase generation" (entropy size, word count, checksum typo).
- [x] 1.3 `src/lib/crypto/keys.ts`: HKDF derivation with the locked salt and labels; base64url encoding. Tests: "Key derivation is locked and versioned" (fixed vector, independence, label drift).
- [x] 1.4 `src/lib/crypto/aad.ts`: entry and vault AAD builders from UUID strings. Tests: "Unambiguous AAD" (fixed vectors, moved ciphertext, entry versus vault).
- [x] 1.5 `src/lib/crypto/envelope.ts`: AES-GCM seal and open for entries and the vault, shape validation after decryption. Tests: "Entry encryption envelope" and "Vault encryption envelope" (fixed vector with an injected nonce, round trip, every single-bit flip over the whole envelope, nonce uniqueness, wrong shape).
- [ ] 1.6 `src/lib/crypto/key-store.ts`: import as non-extractable `CryptoKey`, IndexedDB save, load, delete. Tests: "Key storage on the device" (export rejects, sign-out deletes, reload keeps).

## 2. Migration and database functions

- [x] 2.1 Additive migration: `users.is_owner`, `invites.created_by`, `invites.grants_owner`, and functions `register_user`, `login_lookup`, `create_invite`, `list_invites`, `delete_my_account` with fixed `search_path`, `REVOKE ... FROM PUBLIC`, and conditional grants.
- [x] 2.2 DB tests: functions behave as specified; invite consumption is atomic under two parallel callers; `kas_app` still cannot read or write `invites` directly; RLS on `users` still hides rows without identity; `check:migrations` is clean.
- [x] 2.3 Update the Prisma schema for the new columns; run `prisma validate`; confirm the generated client builds.

## 3. Server building blocks (pure, tested without HTTP)

- [x] 3.1 `src/lib/server/argon.ts`: hash and verify with `node:crypto` argon2id (`m=19456, t=2, p=1`), PHC format, constant-time compare, dummy hash, concurrency cap 2. Tests: "Stored hash format", "Dummy verification work", parameters read from the string.
- [x] 3.2 `src/lib/server/session.ts`: token creation, hashing, lifetime rules with an injected clock. Tests: "Session cookie and token" (attributes, idle expiry, daily renewal, 180-day cap, hash only).
- [x] 3.3 `src/lib/server/rate-limit.ts` and `src/lib/api/client-ip.ts` use: windows, hashed keys, 429 with `Retry-After`. Tests: "Rate limits without raw IPs" (11th attempt, spoofed first entry, per-account failures, no raw IP anywhere).
- [x] 3.4 `src/lib/server/origin.ts`, `body.ts` (size, content type), `errors.ts`, `log.ts`. Tests: "Origin check on mutating requests", "Request size and shape limits", logger shape.

## 4. Auth API

- [x] 4.1 `POST /api/auth/register`: invite and atomic user creation, session, uniform error. DB tests: "Invite-only sign-up" (valid, single use, expired, hash only, simultaneous), "Uniform errors" (sign-up causes).
- [x] 4.2 `POST /api/auth/login`, `GET /api/auth/session`: proof verification, uniform error, disabled account. DB tests: "Sign-in by phrase proof", "Uniform errors" (unknown versus wrong secret, identical responses).
- [x] 4.3 `POST /api/auth/logout`, `POST /api/auth/logout-all`, `GET /api/sessions`, `DELETE /api/sessions/{id}`. DB tests: "Active devices and sign-out" (list, revoke other, foreign session 404, everywhere, label length).
- [x] 4.4 `POST /api/invites`, `GET /api/invites`: owner only. DB tests: "Owner creates invites" (in-app, non-owner 403, owner flag on first account).
- [x] 4.5 `scripts/make-invite.ts`: prints token once and the `INSERT`, writes no file. Test: "Owner script output" and that the output has no token in the SQL.
- [x] 4.6 `DELETE /api/data` and `DELETE /api/account` with `HAPUS`. DB tests: "Delete data and delete account".
- [x] 4.7 "Identity only from the cookie" tests: ignored client identity, no cookie, and the route-coverage test that compares routes under `src/app/api` to the IDOR list.

## 5. Data API

- [x] 5.1 `GET /api/vault`, `PUT /api/vault`. DB tests: "Vault read and write with optimistic concurrency" (first write, update, concurrent writers, size limit, missing).
- [x] 5.2 `PUT /api/entries/{id}`, `DELETE /api/entries/{id}`. DB tests: "Entries upsert is idempotent" (same id twice, replace, size limit, malformed id, impossible date, id of another user) and delete idempotence.
- [x] 5.3 `GET /api/entries` with range, keyset paging, and limit cap. DB tests: "Entries list and delete" (range, paging 450 entries, limit cap).
- [x] 5.4 Entry count limit with an advisory lock. DB tests: "Entry count limit" (at 50,000 new versus replace; use a bulk insert to set up).
- [x] 5.5 IDOR and RLS tests with two users for every route: "Cross-user isolation on every data route" (reads, writes, reused connection).
- [x] 5.6 "No readable data on the server" test: run the flows, dump all tables, assert the canary strings are absent; assert log lines have no content.

## 6. Headers

- [ ] 6.1 `src/proxy.ts`: nonce, CSP, and the other headers per the Next 16 docs; matcher. Tests: "Content Security Policy and headers" (nonce differs, policy content, no Service Worker) as unit tests on the proxy function plus an e2e check of the response headers.
- [ ] 6.2 Make the layout read the nonce and confirm every screen and `/galeri` load with zero CSP violations (e2e listener).

## 7. Screens

- [ ] 7.1 Auth client library: fetch wrappers with the Origin-safe calls, session bootstrap, sign-out that also deletes the stored key.
- [ ] 7.2 `/daftar`: invite field, phrase display (shown once), 3-position re-entry check, then register; wrong word sends nothing. Lazy-loaded word list. Tests: "Phrase check gates account creation".
- [ ] 7.3 `/masuk`: phrase entry, gentle error text. Tests: "Wrong phrase message".
- [ ] 7.4 `/profil`: devices list, sign out, sign out everywhere, delete data and delete account sheets (typed HAPUS), invite creation for owners, honest-limits text. Tests: "Honest limits are shown".
- [ ] 7.5 Redirect rules: `/` without a session goes to `/masuk`; auth pages with a session go to `/profil`.

## 8. End to end and gates

- [ ] 8.1 e2e (Asia/Jakarta, also `TZ=UTC`): sign up with an invite, re-entry check, sign out, sign in with the phrase, two browser contexts (two devices), sign out everywhere. "Sign-up then sign-in on a new device".
- [ ] 8.2 e2e: save an entry with a canary note through the API from the page, then run the "no plaintext in database" dump check from 5.6 against the e2e database.
- [ ] 8.3 axe on every auth screen and state (including the phrase sheet and delete sheets): "Accessible".
- [ ] 8.4 `npm run budget`: each route at or under 150 KiB gzip; confirm the word list and crypto code are not in the initial chunks of other routes.
- [ ] 8.5 Run all CI gates locally (lint, typecheck, unit, db, tokens, contrast, secrets, migrations, audit, build, budget, e2e, Trivy on both images); confirm no secret or phrase appears in any log.
- [ ] 8.6 Update the README `[OWNER]` section (first invite procedure and the first-deploy checks), `AGENTS.md` if a rule changed, and `docs/DECISIONS.md`; write the final report (done, evidence, own decisions, what the owner must do).
