## 1. Server

- [x] 1.1 Migration adding `invite_valid(text)` (SECURITY DEFINER, `search_path` pinned, REVOKE from PUBLIC, GRANT to `kas_app`); `npm run check:migrations` passes.
- [x] 1.2 `LIMITS.inviteCheckIp`; `inviteCheck` in `src/lib/api/auth.ts` (pure `Request -> Response`) and route `src/app/api/auth/invite-check/route.ts`.
- [x] 1.4 Remove the sign-up rate limit; `register` looks the invite up (`invite_valid`) before hashing.
- [x] 1.3 Add the route to the IDOR/route-list tests.

## 2. Client

- [x] 2.1 `checkInvite` in `src/lib/client/auth.ts`.
- [x] 2.2 `SignUpFlow`: check on step 1 before generating the phrase; gentle errors for invalid, limited, and network cases.

## 3. Tests (names mention the requirement "Invite pre-check before the phrase")

- [x] 3.1 db: valid passes and leaves the invite unused; unknown, used, expired, and malformed bodies give identical 400s; rate limit gives 429 and does not consume the register limit; race after check is rejected by register. Also: sign-up has no rate limit; unusable invite is rejected before hashing.
- [x] 3.2 unit: `SignUpFlow` stays on step 1 with the error and never generates a phrase on rejection; moves to the phrase step on success.
- [x] 3.3 e2e: a random code on `/daftar` shows the error and no phrase; a real code reaches the phrase; axe passes on the error state. Jakarta and `TZ=UTC`.

## 4. Closing

- [x] 4.1 Run all gates (lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit, db, e2e, budget); push the branch; report; stop for the owner to merge. Archiving happens at the very end.
