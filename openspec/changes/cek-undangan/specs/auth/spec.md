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
- **THEN** further checks get 429 with `Retry-After`, and the sign-up limit of 5 per hour is not consumed by checks
