# Proposal

## Why

Accounts, encryption, and the data API exist, but nobody can record a rupiah yet. This change is the first thing a person does every day: write down an expense or income in a few taps, see what was recorded, fix mistakes, keep working with a bad signal, and take the data out as a CSV. It is the core of Kas Harian and the base that subscriptions, summaries, targets, and import build on.

## What Changes

- **Record (F03):** the Catat screen with a numpad for the amount, date chips (today, yesterday, pick a date), a category chip row, an optional note, and an "Urungkan" (undo) toast after saving. Entries are encrypted on the device with the keys from `auth-e2ee` and stored through `PUT /api/entries/{id}`.
- **Categories (F04):** custom categories kept in the encrypted vault: add, rename, archive, reorder. Entries point at a category by a stable id, so renaming never orphans history.
- **History (F05):** entries grouped by day, search and filters done on the device after decrypting, edit an entry, delete an entry with "Urungkan".
- **Offline queue (F06):** saving, editing, and deleting entries keep working with no signal. At most one pending operation per entry is kept (ciphertext only) and replayed, idempotently, when the connection returns.
- **Greeting (F07):** a time-of-day greeting with the person's name on the Catat screen.
- **CSV export (F08):** decrypted on the device, with protection against CSV formula injection.
- **Delete all data / account (F20):** the server routes and the Profile sheets already exist from `auth-e2ee`. This change makes the client forget the offline queue, in-memory entries, and the default vault when either action runs.
- New domain modules (money, dates with an injected "today", category operations, queue collapsing, history grouping and search, CSV) are pure and unit tested.

## Capabilities

### New Capabilities
- `entries`: recording, editing, and deleting entries; amount and date rules; greeting; undo.
- `categories`: the category list in the vault; add, rename, archive, reorder.
- `history`: day-grouped list, device-side search and filters.
- `offline`: the queue of pending entry operations and its replay.
- `export`: CSV export with formula-injection protection.

### Modified Capabilities
(none. Server routes and schema from `auth-e2ee` are used as they are.)

## Out of scope

- Subscriptions and "paid" marks (`langganan-forecast`), summary, charts, targets, projections (`ringkasan-target`), CSV import (`impor-csv`), reminders, Service Worker or any caching of pages (`poles`).
- Offline editing of categories or the vault (they need the connection; only entries are queued).
- Attachments, receipts, multiple currencies, shared wallets, recurring income.

## Prerequisites

- `auth-e2ee` merged (crypto, vault and entries API, sessions). Its specs (`auth`, `crypto`, `data-api`) are still in `openspec/changes/auth-e2ee/` until that change is archived; this change relies on them as written there.

## Impact

- New: `src/lib/domain/*` (money, dates, categories, queue, history, csv, greeting), `src/lib/client/*` (vault and entries clients, queue storage), screens `/` (Catat) and `/riwayat`, a numpad component, a toast with an action button.
- Server: **no schema or route changes.**
- Initial JS stays at or under 150 KiB gzip per route; the history screen, category sheet, and date picker load lazily.
