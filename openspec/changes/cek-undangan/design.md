## Context

`register` validates the invite inside `register_user` (SECURITY DEFINER), so the first and only server check happens after the phrase steps. Invites are `randomBytes(32)` tokens stored as SHA-256 hashes. The `auth` spec requires identical failure bodies for all sign-up causes.

## Goals / Non-Goals

**Goals:** reject a bad code at step 1; keep uniform failures; keep `register` authoritative.
**Non-Goals:** reserving or consuming the invite at check time; changing invite format or lifetime; telling the person why a code failed (unknown vs used vs expired).

## Decisions

1. **Separate read-only endpoint, not a "dry run" flag on register.** Register needs credentials and a phrase; the check must work before either exists. A flag would also blur the atomic path.
2. **New function `invite_valid(p_invite_hash text) returns boolean`**, SECURITY DEFINER, same predicate as `register_user` (`used_at IS NULL AND expires_at > now()`), no `FOR UPDATE`. Granted to `kas_app`, revoked from PUBLIC. Additive, so it is backward compatible with the previous app version.
3. **Uniform failure** reuses `errorResponse(400, "signup_failed")` for any invalid input (including a non-string or oversized body field), so the message is the same as register's.
4. **Rate limit** `inviteCheckIp: { max: 20, windowMs: 1h }` in `LIMITS`, keyed by the existing hashed-IP scheme (no raw IP kept). 
5. **Client:** `checkInvite(invite)` in `src/lib/client/auth.ts` returns `ok | invalid | limited | network`. `showPhrase` in `SignUpFlow` calls it first, shows the error on step 1, and only then loads the word list and generates the phrase. Messages (Indonesian, gentle): invalid "Kode undangan tidak bisa dipakai. Mintalah kode baru dari pemilik."; limited "Terlalu banyak percobaan. Coba lagi sebentar lagi."; network "Belum bisa memeriksa kode. Cek koneksimu lalu coba lagi."
6. **Oracle risk:** the check reveals validity, as a register attempt already does. With 256-bit codes plus the rate limit, enumeration is infeasible. The check is IP-limited only (no per-code key, since keying by code would store attacker-chosen values).

## Risks / Trade-offs

- A valid-looking check followed by a rejected register is possible (race); handled by the existing rejection path and covered by a test.
- Request count per sign-up rises by one; negligible.

## Update: sign-up rate limit removed (owner decision)

The owner decided the sign-up limit (5 per hour per IP) goes away: invites are 256-bit random tokens handed out by the owner, so they, not the IP, decide who may join. Consequence handled in the same change: `register` used to hash the secret with argon2id before checking the invite, so without a limit a flood of bad codes would be expensive. It now calls `invite_valid` first and rejects an unusable invite without hashing. `register_user` stays the atomic authority. The invite pre-check keeps its own limit (20 per hour per IP) because it is the only endpoint that answers "is this code valid".
