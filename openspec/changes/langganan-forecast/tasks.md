## 1. Pure domain (`src/lib/domain/subscriptions.ts`)

- [ ] 1.1 `Subscription` type and validation (limits 60 and 30, shape per the spec), `cleanSubs`, `cleanSkips` (drop older than 13 months); type `subs` and `skips` in `vault-model.ts` and sanitize on read without throwing
- [ ] 1.2 `chargeDate` (end-of-month clamp, leap year, yearly), `chargesIn`
- [ ] 1.3 `subEntryId` (SHA-256 via a pure-JS audited hash already in the project, version 8, RFC 4122 variant) plus test vectors
- [ ] 1.4 `statusOf` and `groupsFor(month, today)` with the 60-day overdue window
- [ ] 1.5 `forecast(12 months)`, `sAndM`, and the badge count
- [ ] 1.6 Unit tests for every spec scenario (test names contain the requirement name), also under `TZ=UTC`

## 2. Data and client

- [ ] 2.1 Verify, with a test, that the existing `entry.sub` validation and the server accept the deterministic version-8 id (upsert twice gives one row; IDOR; no readable text)
- [ ] 2.2 Client functions: add, edit, end subscription (via `mutateVault`), mark paid (sealed put with the deterministic id), skip, undo paid (queued delete), undo skip
- [ ] 2.3 Statuses from real data: load the needed months of entries plus `skips` (offline-safe, queue merged)
- [ ] 2.4 DB-backed test with two simulated devices marking the same charge: one row

## 3. UI

- [ ] 3.1 Add "/langganan" to the built tabs; the badge, loaded lazily only when `subs` is not empty
- [ ] 3.2 `/langganan` page: month summary, four groups with text labels and icons
- [ ] 3.3 Add, edit, and end subscription sheets
- [ ] 3.4 Mark-paid sheet (amount, date), one-tap "Bayar sesuai nominal", Skip and Undo with an Undo toast
- [ ] 3.5 12-month forecast
- [ ] 3.6 Friendly empty and error states

## 4. Integration

- [ ] 4.1 Deleting a `sub`-tagged record from History restores the charge status (test)
- [ ] 4.2 Offline queue: mark, undo, mark collapses to one operation per entry (test)
- [ ] 4.3 CSV export includes mark-paid records as ordinary records (test)

## 5. Quality

- [ ] 5.1 e2e: mark-paid appears in History totals and an unmarked charge does not; skip; undo; two concurrent contexts yield one record
- [ ] 5.2 axe with no violations on the new page and sheets
- [ ] 5.3 Initial JS stays at or under 150 KiB gzip on every route
- [ ] 5.4 All CI gates and Trivy locally; final report (archiving is done at the very end, with the other changes)
