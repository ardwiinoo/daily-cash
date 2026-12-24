## ADDED Requirements

### Requirement: One pending operation per entry
Saving, editing, or deleting an entry SHALL put an operation in a queue stored in IndexedDB before any network attempt. The queue SHALL hold at most one operation per entry id: a later operation replaces the earlier one, and a delete of an entry whose creation was never sent SHALL remove both. A queued operation SHALL contain only the entry id, the operation kind, `occurred_on`, `key_version`, the base64 ciphertext, and a timestamp. It SHALL contain no amount, category, or note in readable form.

#### Scenario: Edit replaces create
- **WHEN** an entry is saved offline and then edited offline
- **THEN** the queue holds one operation for that id with the newest ciphertext

#### Scenario: Create then delete
- **WHEN** an entry is saved offline and then deleted before any send
- **THEN** the queue holds no operation for that id

#### Scenario: Queue holds no plaintext
- **WHEN** an entry with the note "bakso" is queued
- **THEN** the IndexedDB record contains no readable `bakso` or amount

### Requirement: Replay is idempotent and ordered
When the connection returns (the `online` event, the page becoming visible, or app start) the queue SHALL be replayed one operation at a time using `PUT /api/entries/{id}` or `DELETE /api/entries/{id}`. An operation SHALL be removed only after a 2xx answer. A network failure or 5xx SHALL keep it for the next attempt with backoff. A 401 SHALL keep it until the same account signs in again. Any other 4xx answer except 429 SHALL drop it and tell the user in Indonesian that one entry could not be saved. Replaying the same operation twice SHALL leave one row.

#### Scenario: Offline then online
- **WHEN** the user saves three entries with no connection and the connection returns
- **THEN** three upserts are sent, the queue becomes empty, and the server holds exactly three rows

#### Scenario: Replay after a lost response
- **WHEN** an upsert reached the server but the response was lost and the operation is sent again
- **THEN** the server still holds one row for that id

#### Scenario: Server error keeps the operation
- **WHEN** the server answers 503 to a queued operation
- **THEN** the operation stays in the queue and is retried later

#### Scenario: Rejected entry
- **WHEN** the server answers 409 `limit_reached` to a queued create
- **THEN** the operation is dropped, the entry is removed from the screen, and a gentle message says it could not be saved

### Requirement: Queue belongs to the signed-in account
The queue SHALL be deleted when the user signs out, signs out everywhere, deletes all data, or deletes the account. A queue SHALL never be sent with another account's session.

#### Scenario: Sign-out clears the queue
- **WHEN** the user signs out with two operations pending and a different account signs in on the same browser
- **THEN** the second account's session sends nothing from the first queue

### Requirement: Honest offline limits
The app SHALL tell the user plainly that entries can be recorded offline on a screen that is already open, but that opening another page and editing categories need a connection. The app SHALL NOT add a Service Worker or cache pages, RSC payloads, or `/api/*` in this change.

#### Scenario: Offline notice
- **WHEN** the browser reports it is offline
- **THEN** the Catat screen shows a gentle notice and keeps Simpan enabled

#### Scenario: Categories offline
- **WHEN** the user tries to add a category while offline
- **THEN** it is refused with a message that this needs a connection, and nothing is queued

#### Scenario: No caching
- **WHEN** the built app is inspected
- **THEN** it registers no Service Worker and sets no cache for pages or `/api/*`
