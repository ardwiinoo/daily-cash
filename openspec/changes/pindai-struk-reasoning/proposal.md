# Proposal

## Why

In production a receipt scan failed with 503 after 35 seconds: one model answered with a server error after 6.9 s, one used its full 20 s, and one was cut off after the last 8 s. The three kenari models think before they answer. Without control over that, they are too slow, or use up their tokens before the answer starts. The log does not say enough to tell these cases apart.

## What Changes

- Scans ask kenari models to answer without reasoning. The level comes from `SCAN_REASONING_EFFORT` (default `none`, empty sends nothing).
- If a model refuses that setting, it is asked again with `low`, then without the setting. What worked is remembered per model in memory.
- Nothing new is sent to OpenCode: its documentation does not say which request field controls reasoning.
- Reasoning text is never used as an answer and never logged. The code already reads only `message.content`; the rule now has a requirement and tests.
- A lower token limit where reasoning is off.
- Log lines gain the HTTP status, the provider's error code, `finish_reason`, and whether the answer was empty.
- A model that timed out rests for 5 minutes, like one with a server error.
- Smaller uploads from the phone.
- `SCAN_TRY_TIMEOUT_MS` and `SCAN_BUDGET_MS`.
- `npm run scan:try -- --each <file>` compares every model in `SCAN_CHAIN` in one table.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `receipt-scan`: reasoning off, time limits from settings, log content, and the comparison mode of the trial script.

## Out of scope

- Choosing or ordering the models. The owner does this in `SCAN_CHAIN` with the comparison table.
- `response_format` and streaming.
- Database, API, vault, and consent changes.

## Prerequisites

`pindai-struk`, merged and deployed.
