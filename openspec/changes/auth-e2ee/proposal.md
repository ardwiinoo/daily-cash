# Proposal

## Why

Kas Harian cannot store a single record until a person can create an account, sign in, and encrypt data in the browser. The product promise is that the server holds only ciphertext and minimum metadata (`occurred_on`, size, `user_id`). This change builds that promise: a 12-word recovery phrase that never leaves the device, the key derivation that turns it into a login proof and an encryption key, the server side that verifies the proof without being able to read anything, invite-only sign-up, sessions, and the data API (vault and entries) behind row-level security.

It is the most security-sensitive change in the project. Several choices in it (HKDF labels and byte layout, AAD encoding, ciphertext envelope) cannot be changed later without making every user's data unreadable, so they are fixed here with test vectors.

## What Changes

- **Client keys:** BIP-39 12-word phrase from `crypto.getRandomValues`, shown once with a re-entry check before the account is created. HKDF-SHA-256 derives `auth_lookup`, `auth_secret`, `enc_key` with versioned labels. The word list loads lazily.
- **Encryption:** AES-256-GCM, 96-bit random nonce, unambiguous fixed-width AAD, envelope format for `entries.ciphertext` and `vault.blob`. The `CryptoKey` is non-extractable and kept in IndexedDB.
- **Server auth:** argon2id over `auth_secret`, account lookup by `auth_lookup`, uniform error messages, rate limits for login and sign-up without storing raw IPs.
- **Invites (D6):** sign-up only with a single-use, expiring invite token stored as a hash. A local script lets the owner create the first invite; the owner creates later ones in the app.
- **Sessions:** 256-bit token stored as a hash, cookie `__Host-session`, identity only from the cookie, `Origin` check on every mutating method, expiry and renewal, device list, revoke one, sign out everywhere.
- **Data API:** `vault` (optimistic concurrency by version), `entries` (idempotent upsert by client-made UUID, size and count limits), delete all data, delete account. Everything runs through `withUser` and RLS.
- **Headers:** CSP with nonce and `frame-ancestors 'none'` (pages become dynamic), plus basic security headers.
- **UI (Indonesian):** sign-up with invite, phrase display and re-entry check, sign-in with phrase, Profile with active devices, sign out, sign out everywhere, delete data, delete account, and an honest note about the limits of E2EE.
- **Migrations (additive only):** `users.is_owner`, `invites.created_by`, `invites.grants_owner`, and narrow `SECURITY DEFINER` functions (the app role cannot insert into `users` or touch `invites` directly today).

## Capabilities

### New Capabilities
- `auth`: invite-only sign-up, sign-in by phrase proof, uniform errors, rate limits, sessions, devices, sign out, owner invites, account deletion, CSP and request-origin rules.
- `crypto`: phrase generation and verification, key derivation with locked labels and test vectors, AES-GCM envelope, AAD encoding, non-extractable key storage.
- `data-api`: vault and entries endpoints, limits, idempotent upsert, per-user isolation (IDOR), delete all data.

### Modified Capabilities
(none. The `platform` requirements stay as they are; this change adds behavior on top of the existing schema and RLS.)

## Out of scope

- Service Worker, offline queue, and any caching (a later change; this one adds no Service Worker).
- Entry and category screens, the numpad, history, export (`catat-riwayat`). This change only ships the data API and the crypto they will use.
- Passkeys (D4), password-style recovery, phrase change or key rotation (`key_version` stays 1), email or phone verification.
- Push reminders and the scheduler (`pengingat`), CSV import.
- Server-side padding of ciphertext sizes (size is allowed metadata).

## Prerequisites

- `fondasi` and `deploy-wiring` (merged): schema with RLS, `withUser`, `find_session`, pipeline, migrate image.
- The housekeeping PR named in the task prompt should be merged first.

## Impact

- New dependencies (exact pins): `@scure/bip39`, `@noble/hashes`. Server argon2id uses `node:crypto` (no new package; see design).
- New migration `..._auth_e2ee` (additive, backward compatible).
- New code: `src/lib/crypto/*`, `src/lib/domain/*` (pure helpers), `src/lib/api/*` (pure handlers), `src/app/api/*` route wrappers, `src/proxy.ts`, auth screens, Profile.
- Initial JS budget stays at or under 150 KiB gzip per route (word list and argon2 are not in the initial bundle).
- **[OWNER]** steps are listed at the end of `design.md`.
