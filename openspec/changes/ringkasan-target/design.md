## Context

Entries (`catat-riwayat`) and subscriptions (`langganan-forecast`) are on `main`. The client already has: `loadMonth`, `loadAll`, `fetchRange`, `openAll`, `mergePending` (entries merged with the offline queue), `mutateVault` (re-applies on conflict), the pure `subscriptions.ts` with `sAndM`, `groupsFor`, `statusOf`, `loadPaid` (reads paid charges), and the lazy page pattern (a thin client component that dynamically imports the body, which keeps a route's initial JS small). The server has no knowledge of amounts, categories, or months and does not change.

## Decisions

### Data

1. **Vault fields** (v:1, added next to the existing ones, unknown fields preserved):
   - `target: number` (whole rupiah, 0 or absent = none)
   - `catTargets: { [categoryId]: number }`
   - `alerts: { [key]: true }` where key is `YYYY-MM:all:80`, `YYYY-MM:all:100`, `YYYY-MM:all:proj`, or `YYYY-MM:<categoryId>:80|100`. Keys older than 13 months are dropped whenever one is written (same rule as `skips`). Amount cap 9,999,999,999 like entries; at most 30 category targets (the number of categories).
2. **V, S, used** come from entries by record date: `V` = expenses without `sub`, `S` = expenses with `sub` dated in the month, used = `V + S`. `M` comes from `sAndM(...).M` for the month's period (pending and overdue charges, not skipped). A subscription for December paid on 2 January therefore counts in January's used amount (consistent with the subscriptions spec) and December's charge is no longer in `M`.
3. **Balance** = all income minus all expenses over all entries (all-time), separate from the month cards. It needs every entry, so it loads all pages (500 per request, chunked decryption) after the month figures are on screen, shows progress, and is cached in memory until the data revision changes. Accounts hold at most 50,000 entries.
4. **Past months** are shown against the current target and labelled "pakai target sekarang"; no per-month history of targets.

### Pure modules (no React, no clock, no storage)

- `src/lib/domain/summary.ts`: `monthTotals`, `categoryShares(entries, cats, maxSlices=6)`, `dailySeries(entries, month)`, `monthlySeries(entries, endMonth, n=6)`, `biggest(entries, cats)`, `balance(entries)`. All ignore unreadable entries and report how many were skipped.
- `src/lib/domain/budget.ts`: `figures(...)` returning `{V,S,M,used,pct,allowance,projection}`, `warningsFor(before, after, target, month, alerts)` for a save, `projectionNote(...)`, `pruneAlerts(alerts, today)`. "Today" is always an argument; `d` and `D` come from it.
- `src/lib/domain/chart.ts`: geometry only (arc paths for the donut, bar rectangles), tested without a browser.

### Screens and loading

- `/ringkasan` is a thin client component that lazily loads the body. Chart components are our own SVG (D5): slice and bar outlines in the tone's ink color (1.5 px through a token), a text list or table for every chart, and no information carried by color alone. Bars use `viewBox` units so no pixel values appear in CSS.
- The month data uses `loadMonth`; the 6-month range uses `fetchRange` once for six months; the balance uses `loadAll`. All go through `mergePending`, so queued entries count and offline still works from what the queue holds (with a notice).
- **Warnings after save:** Catat dynamically imports `budget.ts` and the entry reader only when the vault has a target or category targets. It computes used before and after the new entry (month entries are loaded once and kept in memory), shows at most one toast, and records the alert keys with `mutateVault` (best effort: offline skips the write and may repeat on the next save; that is accepted). Edits and deletes never raise warnings.
- The tab bar already lists Ringkasan; it becomes visible by adding `/ringkasan` to the built routes.
- **Budget:** `/` is at 149.1 KiB gzip. Everything new in Catat is lazy; the Ringkasan route has only a small shell.

### Wording (gentle, never judging)

80%: "Sudah sekitar 80% dari targetmu bulan ini." 100%: "Targetmu bulan ini sudah tercapai. Tidak apa-apa, kita pantau pelan-pelan." Projection note: "Kalau pola ini berlanjut, bulan ini bisa melewati target. Cek pelan-pelan ya."

## Security impact

Targets and `alerts` live only in the encrypted vault. Summaries are computed after decrypting on the device; the only requests are the existing date-range listings, so the server learns nothing new beyond which date ranges are read (it already sees `occurred_on`). Chart text and legends are built in the DOM from decrypted data and never sent anywhere. Nothing is logged.

## Alternatives rejected

- **Server-side totals:** impossible under E2EE.
- **Storing the balance or monthly totals in the vault:** a second source of truth that drifts when entries are edited or deleted offline.
- **A charting library:** large for the 150 KiB budget; the shapes needed (donut, bars) are small.
- **Warning keys without the month:** would suppress warnings forever after the first month.
- **Alerting on edits or deletes:** surprising and noisy; saves only.

## Risks

- Computing the balance over many entries on a slow phone: chunked decryption with progress, month figures shown first.
- Two devices raise the same warning before syncing: at worst one extra toast; accepted.
- A target reached through a paid subscription (not a manual entry) is not announced until the next save; accepted.
- `/` stays close to the 150 KiB limit; the budget check is part of the tasks.

## Migration plan

None. New vault fields are optional; older clients ignore them and keep them.

## Decisions I need from you before apply

1. **Balance definition:** all-time income minus expenses over all entries (proposed), shown apart from the month cards. Alternative: month-only, no all-time balance.
2. **Targets apply to every month** with no history; past months are labelled "pakai target sekarang" (proposed).
3. **Biggest spending** = the top category and the top day of the month (proposed), real expenses only.
4. **Donut** shows at most 6 slices; the rest combine into "Lainnya gabungan" (proposed).
5. **Warning storage** as `alerts` keys in the vault, per month, per target, per level (proposed), including per-category targets.
6. **Wording** of the three messages above (proposed).
