## ADDED Requirements

### Requirement: Vault read and write with optimistic concurrency
The system SHALL store at most one vault per user. `GET /api/vault` SHALL return `{version, blob, updated_at}` with `blob` as base64 of the stored bytes, or 404 when the user has no vault yet. `PUT /api/vault` SHALL take `{expected_version, blob}` where `expected_version` is 0 for the first write, SHALL succeed only when it equals the stored version, increase the version by 1, and answer `{version}`; otherwise it SHALL answer 409 with `{error:"version_conflict", version}` and change nothing. The decoded blob SHALL be at most 65,536 bytes and at least 30 bytes (the minimum envelope length).

#### Scenario: First write
- **WHEN** a user with no vault sends `expected_version` 0 and a 100-byte blob
- **THEN** the response is 200 with version 1

#### Scenario: Update
- **WHEN** the stored version is 3 and the client sends `expected_version` 3
- **THEN** the response is 200 with version 4 and a later read returns the new blob

#### Scenario: Concurrent writers
- **WHEN** two clients both read version 3 and then both write with `expected_version` 3
- **THEN** one gets 200 with version 4 and the other gets 409 with version 4 and the first client's blob is the one stored

#### Scenario: Vault size limit
- **WHEN** a blob of 65,537 decoded bytes is sent
- **THEN** the response is 413 and nothing is stored, and a blob of exactly 65,536 bytes is accepted

#### Scenario: Missing vault
- **WHEN** a new user reads the vault
- **THEN** the response is 404

### Requirement: Entries upsert is idempotent
`PUT /api/entries/{id}` SHALL take `{occurred_on, ciphertext, key_version}` and create or replace the entry with that `id` for the acting user. `id` SHALL be any well-formed lowercase UUID of version 1 to 8 with the RFC 4122 variant. Repeating the same request SHALL leave exactly one row. The response SHALL be 201 for a new row and 200 for a replaced row. `occurred_on` SHALL be a real date from 2000-01-01 to 2100-12-31. `ciphertext` SHALL be base64 of 30 to 4,096 bytes. `key_version` SHALL be a positive integer. The server SHALL NOT parse or inspect the ciphertext.

#### Scenario: Same id twice gives one row
- **WHEN** the same upsert is sent twice, including a deterministic version-8 id
- **THEN** the table holds one row for that id and the second response is 200

#### Scenario: Replace keeps the id and user
- **WHEN** an upsert with a new ciphertext is sent for an existing id
- **THEN** the row has the new ciphertext, the same `id` and `user_id`, and a newer `updated_at`

#### Scenario: Ciphertext size limit
- **WHEN** a ciphertext of 4,097 bytes is sent
- **THEN** the response is 413 and nothing is stored, and a ciphertext of exactly 4,096 bytes is accepted

#### Scenario: Malformed id
- **WHEN** the id is `not-a-uuid`, uppercase, or has version digit 0 or 9
- **THEN** the response is 400 and nothing is stored

#### Scenario: Impossible date
- **WHEN** `occurred_on` is `2026-02-30`
- **THEN** the response is 400

#### Scenario: Id belongs to another user
- **WHEN** user B upserts an id that already exists for user A
- **THEN** the response is 409 `{"error":"conflict"}` and A's row is unchanged

### Requirement: Entries list and delete
`GET /api/entries` SHALL return the acting user's entries ordered by `occurred_on` then `id`, with optional `from` and `to` dates (inclusive), a `limit` of at most 500 (default 200), and an opaque `cursor` for the next page. Each item SHALL contain `id`, `occurred_on`, `ciphertext` (base64), `key_version`, and `updated_at`. `DELETE /api/entries/{id}` SHALL delete the acting user's entry and answer 204, also when it does not exist.

#### Scenario: Range filter
- **WHEN** a user has entries on 2026-12-01, 2026-12-15, and 2027-01-02 and lists from 2026-12-01 to 2026-12-31
- **THEN** exactly the first two are returned in date order

#### Scenario: Paging
- **WHEN** a user has 450 entries and lists with `limit` 200 and follows the cursor
- **THEN** pages hold 200, 200, and 50 items with no repeats and no gaps

#### Scenario: Limit above maximum
- **WHEN** the client asks for `limit` 5000
- **THEN** at most 500 items are returned

#### Scenario: Delete is idempotent
- **WHEN** the same delete is sent twice
- **THEN** both answer 204 and no row remains

#### Scenario: Cannot delete another user's entry
- **WHEN** user B deletes an id that belongs to user A
- **THEN** the response is 204 and A's entry still exists

### Requirement: Entry count limit
An account SHALL hold at most 50,000 entries. An upsert that would create the 50,001st entry SHALL be answered 409 `{"error":"limit_reached"}`. Replacing an existing entry at the limit SHALL still work.

#### Scenario: At the limit
- **WHEN** an account has 50,000 entries and a new id is upserted
- **THEN** the response is 409 `limit_reached` and the count stays 50,000

#### Scenario: Replace at the limit
- **WHEN** an account has 50,000 entries and an existing id is upserted
- **THEN** the response is 200

### Requirement: Cross-user isolation on every data route
Every route that reads or writes user data SHALL run through `withUser` with the user id taken from the session and SHALL be covered by an IDOR test with two users.

#### Scenario: Reads are isolated
- **WHEN** users A and B each have a vault and entries and A lists entries and reads the vault
- **THEN** only A's rows are returned

#### Scenario: Writes are isolated
- **WHEN** A upserts and deletes entries and writes the vault
- **THEN** none of B's rows change

#### Scenario: Reused connection
- **WHEN** a pooled connection served user A and then serves a request with no session
- **THEN** the second request sees no rows and is answered 401 before any query

### Requirement: No readable data on the server
After the full flows (sign-up, vault write, entry upserts, sign-out, sign-in, delete) the database SHALL hold no readable text of user content, and logs SHALL contain one line per event without bodies, ids of entries, IPs, tokens, hashes, or phrases.

#### Scenario: Database holds no plaintext
- **WHEN** an e2e flow stores an entry with the note `rahasia-uji-123` and an amount of `98765`
- **THEN** a dump of every table and every column contains neither string, in text or as the raw bytes of a column

#### Scenario: Logs carry no content
- **WHEN** the server handles sign-up, sign-in, and a data write
- **THEN** each produced a single log line with event name, status, and duration, and none contains the invite token, phrase words, `auth_lookup`, `auth_secret`, a cookie, or a request body

### Requirement: Request size and shape limits
The server SHALL reject request bodies larger than 100 KB with 413 before parsing, SHALL accept only `application/json` for body routes, and SHALL answer errors as `{"error":"<code>"}` with no stack trace, SQL text, or database message.

#### Scenario: Oversized body
- **WHEN** a body of 200 KB is posted
- **THEN** the response is 413 and the body was not parsed

#### Scenario: Wrong content type
- **WHEN** a body route receives `text/plain`
- **THEN** the response is 415

#### Scenario: Database error does not leak
- **WHEN** a query fails inside a route
- **THEN** the response is 500 `{"error":"server_error"}` and contains no SQL or connection text
