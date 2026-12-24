## ADDED Requirements

### Requirement: Invite-only sign-up
The system SHALL allow account creation only with an invite token. Tokens SHALL be 256-bit random values shown once to their creator, stored only as a SHA-256 hash, valid for one use, and expire 7 days after creation. Sign-up SHALL be one atomic step: a valid invite is consumed and the user is created together, or neither happens. The sign-up request SHALL carry `auth_lookup` and `auth_secret` but never the phrase or `enc_key`.

#### Scenario: Valid invite creates an account
- **WHEN** a client posts a valid unused invite token with a new `auth_lookup` and `auth_secret`
- **THEN** the response is 201, a session cookie is set, the user exists, and the invite is marked used by that user

#### Scenario: Invite is single use
- **WHEN** a second sign-up request uses an invite token that was already used
- **THEN** the response is the uniform sign-up error and no user is created

#### Scenario: Expired invite
- **WHEN** an invite token is used 7 days and 1 second after it was created
- **THEN** the response is the uniform sign-up error and no user is created

#### Scenario: Only the hash is stored
- **WHEN** an invite is created
- **THEN** the database holds the SHA-256 hash of the token and no column contains the token itself

#### Scenario: Two simultaneous sign-ups on one invite
- **WHEN** two sign-up requests with the same valid invite run at the same time
- **THEN** exactly one user is created

### Requirement: Owner creates invites
The first invite SHALL be creatable only by the server owner outside the app, through a local script that prints the token once and a ready-to-run SQL statement that inserts only its hash, with the flag that makes the invited account the owner. A signed-in owner account SHALL be able to create further invites in the app. A non-owner account SHALL NOT be able to create invites.

#### Scenario: Owner script output
- **WHEN** the local invite script runs
- **THEN** it prints the token once and an `INSERT` statement containing the hash and expiry, writes no file, and the statement contains no token

#### Scenario: Owner creates an invite in the app
- **WHEN** a signed-in owner creates an invite
- **THEN** the response contains the token once and later listings show only that an invite exists with its expiry and whether it is used

#### Scenario: Non-owner cannot create invites
- **WHEN** a signed-in non-owner calls the invite creation route
- **THEN** the response is 403 and no invite row is created

#### Scenario: First invited account is the owner
- **WHEN** an account signs up with an invite created by the script with the owner flag
- **THEN** that account has `is_owner` true and accounts created with in-app invites have it false

### Requirement: Sign-in by phrase proof
The system SHALL sign a user in when `auth_lookup` identifies an account and argon2id verification of `auth_secret` against the stored `auth_hash` succeeds and the account is not disabled. `auth_hash` SHALL be an argon2id hash of `auth_secret` with a random 16-byte salt and the parameters recorded in the stored string. Verification SHALL compare in constant time and SHALL do the same work whether or not the account exists.

#### Scenario: Successful sign-in
- **WHEN** a client sends the `auth_lookup` and `auth_secret` of an existing account
- **THEN** the response is 200 with the user id and a new session cookie

#### Scenario: Stored hash format
- **WHEN** an account is created
- **THEN** `auth_hash` starts with `$argon2id$v=19$m=19456,t=2,p=1$` and is not equal to or derivable by trivial encoding from `auth_secret`

#### Scenario: Disabled account
- **WHEN** the correct proof is sent for an account with `disabled` true
- **THEN** the response is the uniform sign-in error

### Requirement: Uniform errors
Sign-in and sign-up failures SHALL return the same status and body regardless of the cause. Sign-in SHALL return 401 with `{"error":"login_failed"}` for unknown account, wrong secret, and disabled account. Sign-up SHALL return 400 with `{"error":"signup_failed"}` for unknown, used, or expired invite and for a duplicate `auth_lookup`. Response time for an unknown account SHALL NOT be measurably shorter than for a wrong secret because a dummy hash is verified.

#### Scenario: Unknown account and wrong secret look the same
- **WHEN** one request uses an unknown `auth_lookup` and another uses a known `auth_lookup` with a wrong secret
- **THEN** both responses have status 401 and identical bodies and headers apart from `Date`

#### Scenario: Sign-up causes look the same
- **WHEN** sign-up fails because of an unknown invite, a used invite, an expired invite, or a duplicate `auth_lookup`
- **THEN** all four responses have status 400 and identical bodies

#### Scenario: Dummy verification work
- **WHEN** sign-in is attempted for an unknown account
- **THEN** one argon2id verification is still performed

### Requirement: Rate limits without raw IPs
The system SHALL limit sign-in attempts to 10 per 15 minutes per client IP and 5 failed attempts per 15 minutes per `auth_lookup`, and sign-up attempts to 5 per hour per client IP, answering 429 with a `Retry-After` header when exceeded. The client IP SHALL be the last `X-Forwarded-For` entry. Counters SHALL be keyed by a SHA-256 hash and SHALL NOT keep the raw IP or `auth_lookup`, and SHALL NOT be written to logs.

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

### Requirement: Session cookie and token
The system SHALL create sessions with a 256-bit random token, store only its SHA-256 hash, and send it in a cookie named `__Host-session` with `HttpOnly`, `Secure`, `SameSite=Lax`, and `Path=/` and no `Domain`. A session SHALL expire 30 days after its last use, SHALL be renewed on use at most once per day, and SHALL end at the latest 180 days after creation.

#### Scenario: Cookie attributes
- **WHEN** sign-in succeeds
- **THEN** the `Set-Cookie` header names `__Host-session`, includes `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, and has no `Domain` attribute

#### Scenario: Only the hash is stored
- **WHEN** a session is created
- **THEN** the database holds the SHA-256 hash and no column contains the token

#### Scenario: Idle expiry
- **WHEN** a session is used 30 days and 1 second after its last use
- **THEN** the request is answered 401 as if no cookie was sent

#### Scenario: Renewal
- **WHEN** a session last used 25 hours ago is used again
- **THEN** its expiry moves to 30 days from now

#### Scenario: Absolute lifetime
- **WHEN** a session created 181 days ago was used every day
- **THEN** the request is answered 401

### Requirement: Identity only from the cookie
The server SHALL take the acting user only from the session cookie. Routes SHALL NOT accept a user id, user code, or account identifier from the body, query, path, or headers to decide who acts. Every route SHALL be listed in the IDOR test with two users.

#### Scenario: Client-supplied identity is ignored
- **WHEN** user A calls a data route with `?userId=<B>` and a body field `user_id` set to B
- **THEN** the response contains only A's data and nothing is written for B

#### Scenario: No cookie
- **WHEN** a data or session route is called without a valid session cookie
- **THEN** the response is 401 with `{"error":"unauthorized"}` and no database row is touched

#### Scenario: Every route is in the IDOR test
- **WHEN** the route list in the IDOR test is compared with the routes found under `src/app/api`
- **THEN** every route except the public ones (`healthz`, `auth/register`, `auth/login`) appears in the IDOR test

### Requirement: Origin check on mutating requests
The server SHALL reject every `POST`, `PUT`, `PATCH`, and `DELETE` request whose `Origin` header is missing or does not equal `https://` plus the request `Host` (in non-production builds, and when the test-only variable `KAS_E2E=1` is set, `http://` plus the `Host` is also allowed), with 403 and `{"error":"bad_origin"}`, before reading the body or touching the database.

#### Scenario: Cross-site post
- **WHEN** a mutating request arrives with `Origin: https://evil.example`
- **THEN** the response is 403 `bad_origin` and no row changes

#### Scenario: Missing origin
- **WHEN** a mutating request arrives with no `Origin` header
- **THEN** the response is 403 `bad_origin`

#### Scenario: Same origin
- **WHEN** a mutating request arrives with `Origin` equal to `https://` plus its `Host`
- **THEN** the origin check passes

### Requirement: Active devices and sign-out
A signed-in user SHALL be able to list their active sessions (device label, created time, last used time, which one is the current one), revoke one session, sign out the current session, and sign out of all sessions. Revoking or signing out SHALL delete the session row so the token stops working at once. The device label SHALL come from the client as free text of at most 40 characters and SHALL NOT contain the full user-agent string.

#### Scenario: List devices
- **WHEN** a user with two sessions lists devices
- **THEN** both appear, exactly one is marked current, and no token or token hash appears

#### Scenario: Revoke another device
- **WHEN** a user revokes their other session
- **THEN** that session's cookie is answered 401 on the next request and the current session keeps working

#### Scenario: Cannot revoke someone else's session
- **WHEN** user A revokes a session id that belongs to user B
- **THEN** the response is 404 and B's session still works

#### Scenario: Sign out everywhere
- **WHEN** a user signs out of all sessions
- **THEN** every session of that user is deleted, including the current one, and the cookie is cleared

#### Scenario: Label length
- **WHEN** a sign-in sends a device label of 41 characters
- **THEN** it is truncated to 40 characters or replaced by a default, and never rejects the sign-in

### Requirement: Delete data and delete account
A signed-in user SHALL be able to delete all their entries and vault ("hapus semua data") and to delete their account. Both requests SHALL carry the literal confirmation `HAPUS` in the body, and the screens SHALL ask the user to type it. Deleting the account SHALL remove the user and, by cascade, every session, vault, entry, reminder, and push subscription of that user.

#### Scenario: Delete all data
- **WHEN** a user with 3 entries and a vault deletes all data with the confirmation
- **THEN** their entries and vault are gone, the account and session remain, and another user's rows are unchanged

#### Scenario: Missing confirmation
- **WHEN** either delete request is sent without the exact text `HAPUS`
- **THEN** the response is 400 and nothing is deleted

#### Scenario: Delete account
- **WHEN** a user deletes their account with the confirmation
- **THEN** no row with their user id remains in any table and the session cookie is cleared

### Requirement: Content Security Policy and headers
Every HTML response SHALL carry a `Content-Security-Policy` with a fresh per-request nonce, `script-src` allowing only `'self'` with that nonce and `'strict-dynamic'` and no `'unsafe-inline'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, and `form-action 'self'`. Responses SHALL also carry `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin`. This change SHALL NOT add a Service Worker.

#### Scenario: Nonce differs per request
- **WHEN** two page requests are made
- **THEN** their CSP nonces differ and the inline scripts in each page carry that page's nonce

#### Scenario: Policy content
- **WHEN** a page is requested
- **THEN** the policy contains `frame-ancestors 'none'` and its `script-src` contains no `unsafe-inline`

#### Scenario: Pages work under the policy
- **WHEN** the e2e suite opens every screen of this change
- **THEN** the browser reports no CSP violation

#### Scenario: No Service Worker
- **WHEN** the built app is inspected
- **THEN** it registers no Service Worker

### Requirement: Account screens in Indonesian
The app SHALL provide screens, with Indonesian gentle text, for sign-up with an invite, showing the phrase once with a re-entry check of 3 randomly chosen word positions before the account is created, sign-in with the phrase, and a Profile with active devices, sign-out, sign-out-everywhere, delete data, and delete account. The Profile SHALL state plainly that the server owner could ship malicious code to this app, and that losing the phrase means the data cannot be recovered by anyone.

#### Scenario: Phrase check gates account creation
- **WHEN** the user enters a wrong word in the re-entry check
- **THEN** no sign-up request is sent and the user can try again or view the phrase again

#### Scenario: Sign-up then sign-in on a new device
- **WHEN** a user signs up, signs out, and signs in again with the same phrase in a fresh browser context
- **THEN** the sign-in succeeds and previously saved data can be read

#### Scenario: Honest limits are shown
- **WHEN** the Profile screen is open
- **THEN** it contains the notice about malicious code from the server owner and the notice that a lost phrase means lost data

#### Scenario: Wrong phrase message
- **WHEN** sign-in fails
- **THEN** the message is gentle and says only that the phrase did not match, without saying whether the account exists

#### Scenario: Accessible
- **WHEN** axe runs on the sign-up, phrase, sign-in, and Profile screens in every state
- **THEN** there are no WCAG A or AA violations
