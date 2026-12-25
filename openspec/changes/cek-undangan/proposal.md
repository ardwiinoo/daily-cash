## Why

On `/daftar` the invite code is only checked at the very last step, after the person has seen their 12 words and answered the check questions. A wrong or used code sends them back to step 1 with a rejection, which wastes their time and is confusing: they were allowed to create a recovery phrase that can never be used. The code should be checked the moment it is entered.

## What Changes

- New read-only endpoint `POST /api/auth/invite-check` that answers whether an invite code could be used right now (exists, unused, not expired). It consumes nothing.
- Sign-up step 1 calls it before generating or showing any phrase. On rejection, the screen stays on step 1 with a gentle error and no phrase is created.
- New `SECURITY DEFINER` SQL function `invite_valid(text)` (additive migration, backward compatible).
- A rate limit for the check (20 per hour per IP).
- **BREAKING (owner decision):** the sign-up rate limit (5 per hour per IP) is removed; invites decide who may join. Sign-up now rejects an unusable invite before the argon2id hash, so a flood of bad codes stays cheap.
- `register` stays the single authority: it still validates the invite atomically, so a code that becomes invalid between the check and the final step is still rejected.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth`: adds an invite pre-check requirement and a cheap-rejection requirement, and modifies the rate-limit requirement (defined in the unarchived `auth-e2ee` change; this delta only adds a requirement).

## Impact

- `src/lib/api/auth.ts`, `src/app/api/auth/invite-check/route.ts`, `src/lib/server/rate-limit.ts`, new migration, `src/lib/client/auth.ts`, `src/app/daftar/SignUpFlow.tsx`, tests (db, unit, e2e, IDOR route list).
- Security note: the endpoint tells a caller whether a code is valid, which `register` already reveals per attempt. Invites are 256-bit random tokens, so guessing is infeasible; the rate limit and uniform failure keep it that way. No data shape change, no change to what the server stores.
