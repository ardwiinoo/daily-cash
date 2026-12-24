## Context

The schema, RLS, `withUser`, `find_session(bytea)`, the pipeline, and the migrate image already exist. What is missing is everything a person touches: keys, sign-up, sign-in, sessions, the data API, and the screens. The app role `kas_app` today has `SELECT, UPDATE` on `users`, full DML on `sessions`, `vault`, `entries`, `reminders`, `push_subscriptions`, and **no access at all** to `invites` (RLS is on with no policy). So sign-up, invite handling, login lookup, and account deletion each need a narrow `SECURITY DEFINER` function. The container has `mem_limit` of about 320 MB, runs Node 24 (`node:24-alpine`, Node 24.24), and is a single instance.

## Irreversible decisions (read these first)

These cannot change after real users exist, because any change makes existing data unreadable or locks users out. They are locked by test vectors in the `crypto` spec.

1. **Input to HKDF is the 16 entropy bytes of the phrase**, not the BIP-39 seed (no PBKDF2). Reason: the entropy is the canonical secret, and it avoids a 2048-round PBKDF2 on every sign-in with a library whose cost we do not control. The phrase has 128 bits of entropy so key stretching adds nothing client-side.
2. **HKDF-SHA-256, salt = UTF-8 `kas/v1/hkdf-salt`, length 32, info labels `kas/v1/auth_lookup`, `kas/v1/auth_secret`, `kas/v1/enc_key`.** `auth_lookup` and `auth_secret` are sent as unpadded base64url. The vectors for the public test phrase (all-zero entropy) are in the spec.
3. **Envelope** `0x01 ‖ nonce(12) ‖ ciphertext ‖ tag(16)`; plaintext is UTF-8 JSON with `"v":1`.
4. **AAD** is fixed-width binary: `kas/aad/entry/v1` ‖ user_id(16) ‖ entry_id(16) ‖ key_version(u32 BE) ‖ v(u8) for entries, and `kas/aad/vault/v1` ‖ user_id(16) ‖ key_version(u32 BE) ‖ v(u8) for the vault. The domain tags stop an entry envelope from verifying as a vault envelope. Fixed widths mean no delimiter ambiguity.
5. **`key_version` is 1 and stays 1.** The field exists so a future key rotation change can add 2; this change does not rotate keys.
6. **`user_id` in the AAD is the server's user UUID.** The client learns it from the sign-in or session response. It is not secret; a wrong value only makes decryption fail.

The server-side argon2id parameters are *not* irreversible: the parameters live inside the stored hash string, so they can be raised and old hashes upgraded on the next sign-in.

## Decisions

### Phrase and keys (client)

- Library: `@scure/bip39` (generate, validate, entropy decode) and `@noble/hashes` (`hkdf`, `sha256`), both audited, pinned exactly. No hand-written primitives. AES-GCM, `getRandomValues`, and `CryptoKey` come from WebCrypto.
- The English word list is imported through a dynamic `import()` only on the sign-up and sign-in screens, so it is not in the initial JS of any other route.
- The phrase is held in a component state/ref, wiped when the flow ends, never persisted. The re-entry check asks for 3 distinct random positions of 12. Words are entered one at a time with normalization (trim, lowercase).
- After derivation, `enc_key` bytes are imported as a non-extractable `CryptoKey` and the byte array is zero-filled. IndexedDB stores the `CryptoKey` under a fixed key per origin; sign-out deletes it. Only one account per browser profile is supported.
- The sign-up and sign-in requests carry `auth_lookup` and `auth_secret` and nothing else secret. `enc_key` and the phrase never go over the network.

### Server password hashing: argon2id with `node:crypto`

- Node 24.7+ provides `crypto.argon2()` (async, runs on the libuv threadpool) and `crypto.argon2Sync()`. It is OpenSSL's implementation, so there is no native addon to compile on Alpine and no new dependency to pin or audit. I checked the Node 24 API reference for the parameter names (`message`, `nonce`, `memory` in KiB, `passes`, `parallelism`, `tagLength`).
- **Parameters: `m=19456` (19 MiB), `t=2`, `p=1`, 32-byte tag, 16-byte random salt.** This is the OWASP minimum for argon2id. A local run took about 46 ms.
- **Why these numbers:** the container limit is about 320 MB and Node itself sits around 100 to 150 MB. Each in-flight hash costs 19 MiB. A semaphore caps concurrent hashes at **2**, so the worst case adds about 38 MiB, leaving a safe margin. The input is not a human password but a derived 128-bit-entropy secret, so brute force against a leaked `auth_hash` is infeasible at any realistic cost; argon2 here is defense in depth and its cost mainly bounds how fast an attacker can hammer the login endpoint, which rate limits also cover.
- **Stored format:** PHC string `$argon2id$v=19$m=19456,t=2,p=1$<salt b64>$<hash b64>`. Parameters are read from the string at verify time, so changing them later upgrades hashes lazily. Verification uses `crypto.timingSafeEqual`.
- **Unknown account:** verify against a fixed dummy PHC hash so the time matches.
- **Note on the pepper:** `crypto.argon2` supports a `secret` (pepper). Not used now: it would require a new secret in Infisical and makes recovery of the hash column alone useless, which is nice but out of scope here. Listed as a possible follow-up.

### Invites (D6) and the owner mechanism (needs your approval)

Today the app role cannot read or write `invites`. Proposal:

- **Migration (additive):** `users.is_owner boolean not null default false`; `invites.created_by uuid null` (references `users`, `ON DELETE SET NULL`); `invites.grants_owner boolean not null default false`. New columns are nullable or defaulted, so the old app version keeps working.
- **First invite, no secret on the server or in the repo.** A local script `scripts/make-invite.ts` (not run in CI, not part of the image) generates 32 random bytes, prints the token **once** to the terminal, and prints a single SQL statement:
  `INSERT INTO invites (token_hash, expires_at, grants_owner) VALUES ('<sha256 hex>', now() + interval '7 days', true);`
  The owner runs that statement on the server database through the existing DB access path (as the `kas` owner role, since `kas_app` cannot write `invites`). The statement contains only the hash. The token goes to the invitee over a channel the owner chooses and is never stored. The script writes no file.
- **Later invites from the app:** `POST /api/invites` is allowed only when `users.is_owner` is true for the session user. It calls `SECURITY DEFINER` function `create_invite(p_token_hash text)` which checks `is_owner` from `current_setting('app.user_id')` itself, so even a bug in the route cannot let a non-owner create one. The route returns the token once. `GET /api/invites` returns only `created_at`, `expires_at`, and used or not (never a hash).
- **Sign-up:** `SECURITY DEFINER` function `register_user(p_invite_hash, p_auth_lookup, p_auth_hash, p_tz)` does one transaction: lock the invite row (`FOR UPDATE`), check unused and not expired, insert the user (`is_owner = invite.grants_owner`), mark the invite used. Any failure raises one generic error, so the route can answer the uniform `signup_failed`. Two parallel sign-ups on one invite serialize on the row lock; only one wins.
- **Sign-in lookup:** `SECURITY DEFINER` function `login_lookup(p_auth_lookup text) returns table(id uuid, auth_hash text, disabled boolean)`. Needed because the `users_own` policy hides every row until `app.user_id` is set, and at sign-in we do not know the user yet.
- **Account deletion:** `SECURITY DEFINER` function `delete_my_account()` deletes the user row identified by `app.user_id` (cascade removes the rest). The app role has no `DELETE` on `users` and keeps none.
- Every function sets `search_path` explicitly, `REVOKE ALL ... FROM PUBLIC`, and is `GRANT EXECUTE` to `kas_app` only when that role exists (the same conditional-grant pattern as the baseline migration).

### Sessions

- Token: 32 random bytes, base64url in the cookie; the database stores `sha256(token)` as `bytea`. `find_session` already resolves a hash to a user id; its filter on `expires_at` stays.
- Cookie: `__Host-session`, `HttpOnly; Secure; SameSite=Lax; Path=/`, no `Domain`. `Max-Age` 30 days.
- **Lifetimes (proposal, needs your approval):** idle expiry 30 days from last use; `expires_at` is pushed forward at most once per 24 hours (so reads do not write on every request); hard cap 180 days after `created_at`. No new column is needed: the cap is computed from `created_at`.
- **Origin check:** every non-GET/HEAD request must have `Origin` equal to `https://` + `Host`. Caddy forwards `Host` unchanged. In development and tests (`NODE_ENV !== 'production'`) `http://<Host>` is also accepted. The e2e suite runs the production build over plain http, so it sets the test-only variable `KAS_E2E=1`, which has the same effect and also drops `upgrade-insecure-requests` from the CSP; the deployment never sets it. `SameSite=Lax` plus the Origin check covers CSRF without tokens.
- `__Host-` requires `Secure`. Chromium accepts Secure cookies on `http://localhost`, so the Chromium e2e project works without TLS. Other browsers are not part of the e2e matrix.
- **Device label:** a client-chosen string up to 40 chars (default from a short platform hint such as "Android" or "Komputer"); the full user-agent is not stored.

### Rate limiting (needs your approval)

- **Proposal: in-process memory.** The deployment is a single instance. A `Map` keyed by `sha256(ip)` or `sha256(auth_lookup)` holds `{count, windowStart}`; entries older than the window are pruned. Raw IPs and `auth_lookup` are never stored or logged. Limits: sign-in 10 per 15 minutes per IP and 5 failures per 15 minutes per `auth_lookup`; sign-up 5 per hour per IP.
- **Trade-off:** counters reset when the container restarts (every deploy). An attacker who can force restarts is not a realistic threat for this app, and the argon2 cost plus the 128-bit-entropy secret make online guessing pointless anyway. The per-account limit mainly protects against a stolen `auth_lookup` being used to lock the real user out; see "Lockout" below.
- **Rejected: a DB table of counters.** More writes on the hot unauthenticated path, an `INSERT`/`UPDATE` grant surface for anonymous callers, and it would store a hash of the IP in the database. Rejected for now; revisit if more than one instance is ever run.
- **Lockout:** failures count per `auth_lookup`, but only failures. A successful sign-in resets that account's counter. Since the 6th attempt is blocked for 15 minutes, someone who knows the `auth_lookup` could block the owner. That requires a stolen 32-byte value, which already means the phrase is compromised, so this is accepted.

### API and errors

- Pure handlers `Request -> Response` in `src/lib/api/*`, wrapped by `route.ts`. Each handler: origin check → size/content-type check → session → `withUser` → response. Errors are `{"error":"<code>"}` with fixed codes (`unauthorized`, `bad_origin`, `login_failed`, `signup_failed`, `version_conflict`, `conflict`, `limit_reached`, `bad_request`, `too_large`, `rate_limited`, `server_error`).
- Binary fields travel as base64 in JSON (about 33% bigger; at most about 5.5 KB per entry and 88 KB per vault, which fits the 100 KB body cap: a 64 KiB vault is 87,382 base64 characters plus the wrapper).
- `PUT /api/entries/{id}`: `INSERT ... ON CONFLICT (id) DO UPDATE ... WHERE entries.user_id = current user`. Because RLS hides other users' rows, a conflicting id owned by someone else raises a unique violation (23505), mapped to 409 `conflict`. That reveals only that "this id is taken", which a client with random or secret-derived ids cannot exploit.
- **Count limit:** inside the transaction, take `pg_advisory_xact_lock(hashtext(user_id))`, count rows, and refuse a new row at 50,000. The lock makes the count race-free per user.
- `GET /api/entries` pages by keyset `(occurred_on, id)`; the cursor is the base64url of those two values. A single index `(user_id, occurred_on)` already exists.
- Logging: a small `logEvent(name, status, ms)` that prints one JSON line. It has no parameter that could accept a body, id, IP, or token.

### CSP (Next.js 16)

- Read `node_modules/next/dist/docs/app/guides/content-security-policy.md`: Next 16 uses **`src/proxy.ts`** (the renamed middleware) to create the nonce, set `Content-Security-Policy` on the request and response, and pass `x-nonce`. All pages therefore render dynamically. The policy: `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'; style-src 'self' 'nonce-…'; img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` (development adds `'unsafe-eval'` as the Next doc says).
- The matcher skips `/_next/static`, `/_next/image`, and prefetch requests; `/api/*` gets the security headers but needs no CSP. `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin` are set in the same place.
- Accepted trade-off: dynamic rendering for every page and no static HTML cache.
- `/galeri` stays behind `KAS_GALLERY=1` and also runs under the policy, which keeps the component tests honest.

### Screens and bundle

- Routes: `/daftar` (invite → phrase → check), `/masuk`, `/profil`. `/` redirects to `/masuk` without a session. Sheets, the phrase check, and the device list are loaded lazily (`LazySheet` already exists). The word list and the crypto module load only on the auth screens. Budget gate stays at 150 KiB gzip per route; the base is about 134 KiB, so the auth screens must stay small (keep `@noble/hashes` imports to `hkdf` and `sha2` sub-paths).
- UI strings are Indonesian and gentle. Wrong phrase: "Frasa belum cocok. Coba periksa lagi tiap kata." No mention of whether the account exists.
- Profile text (fixed): the owner of the server could, in theory, send harmful code to this app; and "Kalau frasa hilang, data tidak bisa dipulihkan oleh siapa pun."

## Security impact

- **What the server learns:** `auth_lookup` (a stable pseudonymous id), a hash of `auth_secret`, session metadata, `occurred_on`, sizes, timing of requests, and the request IP at the proxy (not stored by the app). It never sees the phrase, `enc_key`, amounts, categories, notes, names, or subscription data.
- **Compromised database:** an attacker gets ciphertext, argon2id hashes of 128-bit-entropy secrets, and invite and session hashes. Without `enc_key` the data is unreadable; sessions are not usable because only hashes are stored.
- **Compromised server code or build:** can serve malicious JS and read the phrase at entry time. E2EE here protects against a database leak and curious operators, not against a malicious operator. The Profile says so. CSP and no third-party scripts reduce injection risk.
- **XSS:** nonce CSP with `strict-dynamic`, no `unsafe-inline` for scripts, and the key is non-extractable so injected script can use it but cannot export it. Plaintext is rendered only through React (no `dangerouslySetInnerHTML`).
- **CSRF:** `SameSite=Lax` plus the strict Origin check on all mutating requests; no state change on GET.
- **Enumeration and timing:** uniform errors, dummy hash verification, one status and body per failure class.
- **IDOR:** identity from the cookie only, `withUser` and FORCE RLS on every data route; the IDOR test lists every route and fails when a new route is missing.
- **Replay and substitution of ciphertext:** AAD binds user, entry, key version, and format version; a row moved by someone with database access fails authentication. (A database owner can still delete or roll back rows. Not defended.)
- **Logs:** a fixed-shape logger; tests assert that tokens, phrase words, hashes, and bodies never appear.
- **Fixed-input risks:** the test phrase (`abandon ... about`) is public and used only in tests. No real phrase is ever stored in the repo, CI logs, or fixtures.

## Alternatives rejected

- **Derive keys from the BIP-39 seed (PBKDF2).** Slower and no security gain with 128-bit entropy; ties us to the PBKDF2 parameters of the seed spec.
- **Native `argon2` or `@node-rs/argon2` packages.** Native binaries on Alpine/musl add build and supply-chain surface. `node:crypto` argon2 needs nothing new.
- **`argon2-browser` (WASM) on the client.** Would add a large WASM payload to the initial JS and is unneeded for a 128-bit-entropy secret.
- **Password-style login with a username.** Defeats the point of an account with no personal data; the phrase proof is the identity.
- **A CSRF token in addition to the Origin check.** More moving parts; `SameSite=Lax` + strict Origin is sufficient for same-site JSON APIs.
- **Static pages with hash-based CSP.** Next 16 SRI/hash support is partial; the nonce approach is documented and robust despite dynamic rendering.
- **A shared secret or the `DATABASE_URL`-owner path for the first invite.** Would put a secret on the server or in the repo. The local script plus SQL keeps only a hash on the server.
- **In-app owner promotion via a config variable.** A new secret/config surface; `is_owner` from an invite the owner creates is simpler and auditable.

## Risks

- **Locked-out users:** lose the phrase, lose the data. Mitigated only by the re-entry check and clear text; there is no recovery by design.
- **Dynamic rendering** costs LCP; the budget gates will show it, and the auth screens are small.
- **Chrome-only e2e** for the `__Host-` cookie on `localhost`.
- **Argon2 memory spikes** under bursts: bounded by the semaphore of 2 (queued requests wait; rate limits cap the queue growth).
- **In-memory rate limits reset on deploy.** Accepted.
- **Cannot be fully tested locally:** behavior behind Caddy (Host and `X-Forwarded-For`). Checked by the first deploy checklist.

## Migration plan

1. Additive migration `..._auth_e2ee`: the three new columns and the five `SECURITY DEFINER` functions (`register_user`, `login_lookup`, `create_invite`, `list_invites`, `delete_my_account`) plus conditional grants. No drops, renames, or `SET NOT NULL` on existing columns, so `check:migrations` passes without markers and the previous app version keeps running during the swap.
2. Deploy order is unchanged (migrate image first, then the new container).
3. Rollback leaves the new columns and functions in place, which the old version ignores.

## [OWNER] steps after merge (no deploy is triggered by this change)

1. Approve the open decisions below before apply.
2. After the first deploy with this change, run `scripts/make-invite.ts` locally and run the printed SQL on the production database as the `kas` role, then use the token to create your own account (that account becomes the owner).
3. Check on the first deploy: Caddy passes `Host` unchanged and appends the client IP as the last `X-Forwarded-For` entry; the container stays under its memory limit during sign-in (argon2 uses about 19 MiB per hash).
4. No new Infisical variables are required by this design. If you later want the pepper, a new `AUTH_PEPPER` secret would be added then.

## Decisions I need from you before apply

1. **HKDF input, salt, and labels** exactly as in "Irreversible decisions" (the vectors are in the `crypto` spec). Any change must happen now.
2. **argon2id `m=19456, t=2, p=1`**, concurrency cap 2, via `node:crypto`.
3. **Owner mechanism:** `users.is_owner`, `invites.grants_owner`, local script + SQL for the first invite, in-app invites by owners.
4. **Session lifetimes:** 30 days idle, renewal at most daily, 180 days hard cap.
5. **Rate limits in memory** (not in the database), with the numbers in the `auth` spec.
6. **Invite lifetime:** 7 days.
7. **Delete data/account:** typed `HAPUS` on the client plus the same literal checked by the server (no phrase re-entry).
