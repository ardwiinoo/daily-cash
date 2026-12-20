## 1. Pure domain (`src/lib/domain/subscriptions.ts`)

- [ ] 1.1 `Subscription` type, limits (60, 30), `cleanSubs`, `cleanSkips` (drop older than 13 months)
- [ ] 1.2 `chargeDate` (end-of-month clamp, leap year, yearly), `chargesIn`
- [ ] 1.3 `subEntryId` (SHA-256, version 8, RFC 4122 variant) plus test vectors
- [ ] 1.4 `statusOf` and `groupsFor(month, today)` with the 60-day overdue window
- [ ] 1.5 `forecast(12 months)` and `sAndM`
- [ ] 1.6 Unit tests for every spec scenario (test names contain the requirement name)

## 2. Vault and data

- [ ] 2.1 Extend `VaultData` with `subs` and `skips`; `normalizeVault` never throws
- [ ] 2.2 Extend entry content with `sub?: { id, period }`; validate on encrypt/decrypt
- [ ] 2.3 Ensure `entries.id` accepts any UUID version in client, API, and any DB CHECK
- [ ] 2.4 DB tests: upserting the deterministic id twice yields one row; IDOR; no readable text

## 3. UI

- [ ] 3.1 Fifth tab "Langganan" and badge (lazy loaded)
- [ ] 3.2 `/langganan` page: month summary card, four groups, text label plus icon
- [ ] 3.3 Add / edit / end subscription sheets
- [ ] 3.4 Mark-paid sheet (amount, date) and Skip / Undo actions with an Undo toast
- [ ] 3.5 12-month forecast
- [ ] 3.6 Friendly empty and error states

## 4. Integration

- [ ] 4.1 Deleting a `sub`-tagged record from History restores the charge status (test)
- [ ] 4.2 Offline queue: mark-undo-mark collapses into one operation per entry (test)
- [ ] 4.3 CSV export includes mark-paid records as ordinary records

## 5. Quality

- [ ] 5.1 e2e: mark-paid changes the balance; unmarked does not; skip; undo; two concurrent contexts yield one record
- [ ] 5.2 axe with no violations on the new page and sheets
- [ ] 5.3 Initial JS stays <= 150 KiB on every route
- [ ] 5.4 Update local `docs/PROGRESS.md` and archive the change
