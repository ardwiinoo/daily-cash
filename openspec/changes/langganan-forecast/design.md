## Context

E2EE means the server cannot compute anything about subscriptions; it all happens on the client. Real records (`entries`) already have an idempotent offline queue based on client-generated ids. The vault (`vault.blob`) already has optimistic versioning with re-application of pending changes.

Glossary (statuses are lowercase identifiers here; UI labels are Indonesian): `paid` = "Dibayar", `skipped` = "Dilewati", `pending` = "Menunggu", `overdue` = "Terlambat". A *period* is the charge month `YYYY-MM`, distinct from the month of the record's date.

## Goals / Non-Goals

**Goals:** trustworthy charge status without adding server tables; safe across two devices; works offline; pure, easily tested domain functions.
**Non-Goals:** server-driven charge reminders (the server does not know due dates); importing v2 subscriptions; recurring income.

## Decisions

1. **Status is derived, not stored.** `paid` = an entry exists with the deterministic id. Rejected alternative: a per-period flag in the vault, because two sources of truth (flag and record) can drift when the record is deleted from History.
2. **Deterministic entry id** `subEntryId(subId, period)` (SHA-256, UUID version 8). Rejected: random UUID plus lookup of `sub.id/period` inside the encrypted content, because two offline devices would create two records. With a deterministic id the existing upsert `ON CONFLICT (id)` merges them. Consequence: neither server nor client may require UUID v4 for `entries.id`.
3. **`skips` live in the vault**, not as a special entry. A skip has no amount and must not appear in History. Entries older than 13 months are dropped so the vault (max 64 KB) does not grow unbounded.
4. **Period is separate from the record's month.** Period = charge month; record date = payment date. This stops a December charge paid in January from reappearing as overdue. The period is stored in `entry.sub.period`, and the deterministic id already encodes it.
5. **60-day overdue window.** Prevents the list from piling up old charges never marked (for example after travel), without deducting from the balance.
6. **Changing a subscription's amount does not touch old records.** Unlike v2, which closed and recreated the subscription, v3 records already carry their own amount, so changing `amt` is enough.
7. **Pure domain functions** in `subscriptions.ts`: `chargeDate`, `chargesIn`, `statusOf`, `groupsFor(month, today)`, `forecast(months)`, `sAndM(...)`, `subEntryId`. "Today" is always an argument.
8. **Initial JS:** only the small date logic is in the initial bundle; the `/langganan` page, sheets, and forecast load lazily (150 KiB budget).

9. **Subscription shape is explicit** (see the spec): `{ id, name, amt, cycle, day, month?, start, until?, cat }`; ids are 8 base36 characters like categories; skip key `id:period`. This is a data shape and needs the owner's approval before apply.
10. **Category** is stored per subscription; if it is archived or gone, mark-paid falls back to the first active expense category (default "Tagihan" is not assumed).
11. **Badge without extra routes:** after the shell is ready and only when `subs` is not empty, one lazy call loads entries for the previous two months and the current one (the 60-day window plus the current month), derives statuses, and feeds the tab badge. Nothing is loaded for users without subscriptions.
12. **Existing code reused:** `mutateVault` for subs and skips, the offline queue and `sealEntry` for mark-paid (a put with the deterministic id), and a queued delete for undo; `dates.ts` for local dates. The vault model gets typed `subs`.

## Security impact

Subscriptions and skips live only inside the encrypted vault; entries created from them are encrypted like any other (AAD binds `user_id`, `entry_id`, `key_version`, `v`). The deterministic id is derived from `subId` (random, client-side) and the period, so it leaks nothing the server could use beyond what `entries.id` already is.

## Risks / Trade-offs

- A user forgets to mark a charge, so the balance looks higher. Mitigation: the tab badge (there is no Catat card for this).
- Deleting a record from History silently returns the charge to overdue/pending. Accepted and explained by the Undo toast text.
- Two devices marking with different amounts: the last write wins (upsert). Accepted.
- A payment date in a different month than the period means the Subscriptions "paid" group (by period) and the month's expenses (by date) can differ. The UI must label it clearly: "Tagihan periode Desember".

## Migration Plan

No data migration (new v3 repo). The only cross-capability change: validation of `entries.id` accepts any UUID version.

## Open Questions

Proposed answers, to be confirmed by the owner:
- Editing the amount or date of a mark-paid record from History is allowed; it stays `paid` because the id is unchanged.
- Each row has a one-tap "Bayar sesuai nominal" button next to "Atur…" (opens the sheet).
- The subscription shape in decision 9 (data shape, owner approval).
- Fallback category rule in decision 10.
