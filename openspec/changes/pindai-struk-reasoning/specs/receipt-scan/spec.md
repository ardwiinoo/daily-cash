# Spec Delta

## ADDED Requirements

### Requirement: Scans ask for no reasoning
A scan SHALL ask the model not to reason when the provider documents how. For kenari the level SHALL come from `SCAN_REASONING_EFFORT`: `none` by default, nothing sent when set but empty, and the default with a warning for an unknown value. No undocumented field SHALL be sent to a provider.

#### Scenario: Off by default
- **WHEN** a kenari model that lists the level `none` is asked and the variable is not set
- **THEN** the request has `reasoning_effort` equal to `none` and no `reasoning` object

#### Scenario: Model with a switch
- **WHEN** kenari's list says `reasoning_toggle: true` for the model
- **THEN** the request has `reasoning` equal to `{"enabled": false}` and no `reasoning_effort`

#### Scenario: OpenCode
- **WHEN** an OpenCode model is asked
- **THEN** the request has neither field

#### Scenario: Refused setting
- **WHEN** a model answers 400 because of the reasoning setting
- **THEN** it is asked again with `low`, and if that is refused too, once without the setting, within the same attempt

#### Scenario: Remembered
- **WHEN** a model accepted only a request without the setting and another scan starts
- **THEN** its first request in that scan is already without it

### Requirement: Reasoning text is never a result
Only the answer text of a model SHALL be read. Reasoning text SHALL NOT be parsed, shown, stored, or logged.

#### Scenario: Only reasoning came back
- **WHEN** a model answers 200 with `content: null`, `finish_reason: "length"`, and a complete JSON object in `reasoning` and `reasoning_content`
- **THEN** the attempt counts as failed with the outcome `garbled` and the next model is tried

## MODIFIED Requirements

### Requirement: When to try the next model
The next model SHALL be tried after 429, 5xx, a timeout, an unknown or unavailable model, a refusal of our account (401, 402, 403), or an answer that cannot be parsed. Any other 4xx, except a refused reasoning setting, SHALL stop the scan and be logged as our own error. One attempt SHALL last at most `SCAN_TRY_TIMEOUT_MS` (default 20 seconds), one scan at most `SCAN_BUDGET_MS` (default 35 seconds) and at most 4 attempts.

#### Scenario: Our own mistake
- **WHEN** the first model answers 400 for a malformed request
- **THEN** no other model is tried, the user sees the "busy" message, and the quota is given back

#### Scenario: Time limit
- **WHEN** the first two models never answer and the limits are not set
- **THEN** the first is abandoned after 20 seconds, the second after 15 more, and the user gets the "busy" message no later than about 35 seconds after the start

#### Scenario: Limits from settings
- **WHEN** `SCAN_TRY_TIMEOUT_MS` is `10000` and `SCAN_BUDGET_MS` is `45000`
- **THEN** each attempt is abandoned after 10 seconds and no attempt runs beyond 45 seconds

#### Scenario: Invalid limits
- **WHEN** a limit is not a whole number, or is outside 3000 to 45000 for one attempt or 5000 to 50000 for one scan
- **THEN** the default is used and a warning is logged

#### Scenario: Attempt limit
- **WHEN** six models are listed and all answer 500 immediately
- **THEN** exactly 4 are called

### Requirement: Failing models rest
After a 429, a 5xx, or a timeout with its full time a model SHALL be skipped for 5 minutes, or for as long as the provider's `Retry-After` asks, up to 24 hours. A refusal of our account SHALL rest every model of that provider for 1 hour. Calls to kenari `:free` models SHALL stay within 5 per minute. A model that is resting or over that rate SHALL be skipped without counting as an attempt. When no model is available the scan SHALL be refused as busy without using quota.

#### Scenario: Resting model
- **WHEN** model A answered 429 one minute ago and B works
- **THEN** the next scan goes straight to B, and A is tried again once 5 minutes have passed

#### Scenario: Slow model
- **WHEN** model A used its full time without an answer, and B was cut short by the end of the scan
- **THEN** the next scan skips A and asks B

#### Scenario: Provider asks for longer
- **WHEN** a provider answers 429 with `Retry-After: 3600`
- **THEN** that model is skipped for one hour

#### Scenario: Free rate limit
- **WHEN** five calls to kenari `:free` models were made within the last minute
- **THEN** a sixth is not sent within that minute

### Requirement: Receipts are never stored
The server SHALL NOT store receipt images or receipt text, and the app SHALL NOT place them in the database, logs, the offline queue, IndexedDB, browser caches, or the Service Worker. They SHALL exist only in memory for the duration of the request or the open sheet. The log SHALL contain at most one line per request to a provider, with only provider, model, outcome, HTTP status, error code, finish reason, whether the answer was empty, and duration.

#### Scenario: Server storage
- **WHEN** a scan whose image and answer contain the marker "PENANDA-STRUK" succeeds, and another fails
- **THEN** no database table and no log line contains the marker, the amount, or the image

#### Scenario: Diagnosis from the log
- **WHEN** a model answers 502, and another answers 200 with no content and `finish_reason: "length"`
- **THEN** the first line has `http: 502`, the second has `http: 200`, `finish: "length"`, and `empty: true`, and neither has an error message or reasoning text

#### Scenario: Device storage
- **WHEN** a scan has finished and the sheet is closed without saving
- **THEN** IndexedDB, local storage, and Cache Storage contain nothing of the photo or the result

#### Scenario: Keys
- **WHEN** scans succeed and fail
- **THEN** no provider key appears in a response, a log line, or client code

### Requirement: Owner trial script
`npm run scan:try -- <file>` SHALL read one image with the local environment through the same code as the server, and print for each request only what the server would log, followed by the parsed result. With `--each` it SHALL ask every model in `SCAN_CHAIN` once with the same file and print one table with provider, model, outcome, HTTP status, duration, whether the answer was valid JSON, total, and date. It SHALL NOT print keys, raw answers, or reasoning and SHALL NOT touch the database.

#### Scenario: Trial
- **WHEN** the owner runs it on a readable receipt with valid keys
- **THEN** the parsed total, date, and shop are printed and no key is

#### Scenario: Compare models
- **WHEN** the owner runs it with `--each` on a chain of three models of which the first reads the receipt and the second fails
- **THEN** all three are asked and the table has three rows in the order of the chain

#### Scenario: Missing settings
- **WHEN** no usable chain or key is set
- **THEN** it names the missing variables and exits non-zero
