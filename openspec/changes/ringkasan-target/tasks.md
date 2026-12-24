## 1. Pure domain

- [ ] 1.1 `summary.ts`: `monthTotals`, `balance`, `categoryShares` (6 slices plus combined, archived and missing categories), `dailySeries`, `monthlySeries`, `biggest`. Tests: "Summary counts real records only", "Month cards and balance", "Category donut", "Daily bars and six-month comparison", "Biggest spending".
- [ ] 1.2 `budget.ts`: `figures` (V, S, M, used, allowance, projection), `warningsFor`, `projectionNote`, `pruneAlerts`, target validation and sanitising on vault read. Tests for every scenario of "Used amount counts real expenses only", "Daily allowance reserves pending subscriptions" (the worked example 105.750), "Warnings at 80 and 100 percent, once per month", "End-of-month projection" (1.835.000), "Budget figures are pure and testable"; run also with `TZ=UTC`.
- [ ] 1.3 `chart.ts`: donut arcs and bar geometry; tests for angles, rounding, a single slice, and zero totals.
- [ ] 1.4 Type `target`, `catTargets`, `alerts` in the vault model; unknown fields still preserved.

## 2. Client

- [ ] 2.1 Data loaders: month, six-month range, all-time balance with progress, all merged with the queue; unreadable count. DB-backed test with real handlers: figures match what was saved; paid subscriptions count by record date; pending ones do not.
- [ ] 2.2 Target saving through `mutateVault` (two devices, different targets, both survive) and alert recording. DB-backed tests: "Targets live in the vault", "Target data is encrypted" (no readable number or key in any table).
- [ ] 2.3 Post-save check in Catat, lazily loaded only when targets exist; one toast at most; offline skips the vault write.

## 3. Screens

- [ ] 3.1 `/ringkasan` thin shell plus lazy body; add the route to the built tabs.
- [ ] 3.2 Month navigation, month cards, balance with progress.
- [ ] 3.3 SVG donut with legend and text list; empty state.
- [ ] 3.4 Daily bars and six-month bars with text alternatives; "paling boros" panel.
- [ ] 3.5 Target card (progress, "Langganan menunggu" row, daily allowance, projection) and the target sheet (monthly and per category); soft empty and offline messages.
- [ ] 3.6 Gallery additions for the chart components if they are reusable (donut, bar).

## 4. End to end and gates

- [ ] 4.1 e2e (Asia/Jakarta and `TZ=UTC`, fake clock): record entries, the cards and donut match; a pending subscription changes no figure; marking it paid does.
- [ ] 4.2 e2e: set targets, cross 80% and 100% (one toast each, none repeated, none after reload), per-category target, projection note once.
- [ ] 4.3 e2e: two contexts set different targets; offline Ringkasan shows the notice; no readable target or amount in the database dump.
- [ ] 4.4 axe on Ringkasan (empty, with data, target sheet, past month) and the new Catat toast state.
- [ ] 4.5 `npm run budget` at or under 150 KiB gzip per route (especially `/`); all CI gates and Trivy locally; README and local notes; final report. Archiving stays for the very end.
