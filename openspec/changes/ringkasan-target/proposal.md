# Proposal

## Why

People can record entries and track subscriptions, but they cannot yet see where the money went or whether this month is on track. This change adds the Ringkasan (summary) screen and monthly targets with gentle warnings. It also finishes the rule that makes v3 different from v2: only real records reduce the balance and count as "spent"; pending subscription charges are shown and reserved, never spent, and never extrapolated into the end-of-month projection.

## What Changes

- **Summary (F15):** a new Ringkasan tab (`/ringkasan`) with month cards (income, expenses, difference), the total balance, a category donut, daily bars, a 6-month comparison, and a "paling boros" (biggest spending) panel. Month navigation, all computed on the device from decrypted entries. Charts are our own SVG (decision D5), have a text alternative, and never rely on color alone.
- **Targets (F16):** a monthly target and optional per-category targets stored in the encrypted vault, a sheet to set them, a progress card, a daily allowance ("jatah harian"), and warnings at 80% and 100% that appear once per month per target.
- **Projection (F17):** an end-of-month projection that separates subscriptions from variable spending, using the formulas of PRD section 11.
- The Catat screen checks targets after a save (lazily loaded) and shows one gentle toast when a threshold is crossed.
- The Ringkasan tab appears in the tab bar (it is already in the list but hidden until built).

## Capabilities

### New Capabilities
- `summary`: month figures, balance, donut, daily bars, 6-month comparison, biggest spending, all from real records only.
- `budget`: targets, used amount, daily allowance, 80% and 100% warnings once per month, end-of-month projection.

### Modified Capabilities
(none. Subscriptions already expose the pure figures `S` and `M`; this change consumes them.)

## Out of scope

- Server-side summaries or push warnings (the server cannot read amounts).
- Reminders (`pengingat`), CSV import (`impor-csv`), PWA polish (`poles`).
- Recurring income, per-month target history, charts for income categories, exporting charts.

## Prerequisites

- `catat-riwayat` and `langganan-forecast` merged (entries, vault, categories, subscription figures).

## Impact

- Client only. New pure modules under `src/lib/domain/` (`summary.ts`, `budget.ts`), a lazy `/ringkasan` page, SVG chart components, a target sheet, and a post-save check in Catat.
- Vault content gains `target`, `catTargets`, `alerts` (unknown fields are already preserved by older clients).
- **Server: no schema or route changes.** Initial JS must stay at or under 150 KiB gzip on every route; `/` is at 149.1 KiB today, so the Catat check and everything new load lazily.
