## Why

In v2, subscription charges are computed automatically from the subscription list and immediately deduct from the balance, summary, and budget target once the due date passes. There is no way to say that this month's charge was not paid (paused, card declined, skipped on purpose), so any subscription still in the list keeps being deducted. Balance and budget figures then no longer reflect money that actually left.

## What Changes

- The subscription list becomes a source of **forecasts**. Charges no longer create expenses automatically.
- The user marks a charge as **paid** (amount and date adjustable). Only then is a real expense record created that deducts from the balance, summary, and budget.
- The user can **skip** a given month and **undo** a paid or skipped mark.
- The Subscriptions page shows the current month in four groups (Overdue, Pending, Paid, Skipped) and a 12-month forecast.
- A badge on the Subscriptions tab for overdue charges or charges due within 3 days.
- The budget card separates pending subscriptions from variable spending (daily allowance and end-of-month projection); that is finished in the `ringkasan-target` change. This change only provides the figures `S` (paid) and `M` (pending) through domain functions.

## Capabilities

### New Capabilities
- `subscriptions`: the subscription list, per-month charge status derived from real data, mark paid / skip / undo, and forecasts.

### Modified Capabilities
(none; the v3 repo starts empty. Depends on the `entries` and `vault` capabilities from earlier changes.)

## Out of scope

- Server-side reminders for due charges (the server cannot know due dates under E2EE).
- Importing v2 subscriptions; recurring income.

## Impact

- Builds on `catat-riwayat` (merged): `vault.subs` and `vault.skips` already exist as untyped fields in the vault model, `entry.sub` is already validated, and the server already accepts UUID versions 1 to 8. No server work remains.
- There is no balance or summary screen yet; they arrive with `ringkasan-target`. This change proves the rule through History totals and pure functions.
- Client only: `src/lib/domain/subscriptions.ts`, the `/langganan` page, the mark-paid sheet, the fifth navigation tab, and extended vault content (`subs`, `skips`) and entry content (`sub`).
- Server: **no schema or route changes**. The server only needs to accept any well-formed UUID (version 8) for `entries.id`.
- No data migration from v2.
