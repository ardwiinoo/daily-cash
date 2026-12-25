## ADDED Requirements

### Requirement: Invite pre-check before the phrase
The sign-up screen SHALL verify the invite code with the server before it generates or shows a recovery phrase. `POST /api/auth/invite-check` with `{"invite": string}` SHALL return 200 with `{"ok":true}` only when the invite exists, is unused, and has not expired, and SHALL return 400 with `{"error":"signup_failed"}` in every other case, with identical status and body for unknown, used, expired, and malformed codes. The check SHALL NOT mark the invite used or change any data, and the server SHALL store only the hash of the code, as for sign-up. The check is advisory: sign-up SHALL still validate the invite atomically.

#### Scenario: Valid invite passes the check
- **WHEN** an unused, unexpired invite code is sent to invite-check
- **THEN** the response is 200 with `{"ok":true}` and the invite is still unused afterwards

#### Scenario: Rejected invites look the same
- **WHEN** invite-check receives an unknown code, a used code, an expired code, and an empty or non-string code
- **THEN** all responses have status 400 and identical bodies

#### Scenario: Wrong code stops before the phrase
- **WHEN** a person enters an unknown invite code on `/daftar` and submits
- **THEN** a gentle Indonesian error is shown on the same step and no recovery phrase is generated or shown

#### Scenario: Valid code continues to the phrase
- **WHEN** a person enters a valid invite code on `/daftar`
- **THEN** the screen moves to the phrase step

#### Scenario: Code that expires after the check
- **WHEN** the invite is used by someone else after a successful check and before the final sign-up step
- **THEN** sign-up is rejected with the usual `signup_failed` and the person returns to the invite step

#### Scenario: Check has its own rate limit
- **WHEN** one client IP sends more than 20 invite checks within an hour
- **THEN** further checks get 429 with `Retry-After`, and sign-up is not affected

### Requirement: Wrong invite costs no password hashing
Sign-up SHALL look the invite up before it hashes the `auth_secret`, so a request with an unusable invite is rejected without an argon2id computation.

#### Scenario: Unusable invite is rejected before hashing
- **WHEN** sign-up is sent with an unknown invite
- **THEN** the response is 400 `signup_failed` and no argon2id hash is computed

## MODIFIED Requirements

### Requirement: Rate limits without raw IPs
The system SHALL limit sign-in attempts to 10 per 15 minutes per client IP and 5 failed attempts per 15 minutes per `auth_lookup`, and invite pre-checks to 20 per hour per client IP, answering 429 with a `Retry-After` header when exceeded. Sign-up itself SHALL NOT have a rate limit, because who may sign up is decided by the invites the owner hands out. The client IP SHALL be the last `X-Forwarded-For` entry. Counters SHALL be keyed by a SHA-256 hash and SHALL NOT keep the raw IP or `auth_lookup`, and SHALL NOT be written to logs.

#### Scenario: Eleventh sign-in from one IP
- **WHEN** 11 sign-in attempts arrive within 15 minutes from the same last `X-Forwarded-For` entry
- **THEN** the 11th is answered 429 with `Retry-After`

#### Scenario: Spoofed first entry does not help
- **WHEN** requests carry `X-Forwarded-For: <changing value>, 2.2.2.2`
- **THEN** they all count against `2.2.2.2`

#### Scenario: Per-account failure limit
- **WHEN** 5 wrong-secret attempts for one `auth_lookup` come from 5 different IPs
- **THEN** the 6th attempt for that account is answered 429

#### Scenario: No raw IP kept
- **WHEN** rate limiting is active and a request is made
- **THEN** no log line or stored value contains the raw IP

#### Scenario: Sign-up is not rate limited
- **WHEN** one IP sends 8 sign-up requests within an hour
- **THEN** none is answered 429
