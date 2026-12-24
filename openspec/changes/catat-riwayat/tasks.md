## 1. Pure domain (no React, no clock, no storage)

- [x] 1.1 `money.ts`: `parseDigits`, `formatRupiah`, numpad reducer (digits only, leading zero, cap 9,999,999,999, backspace, clear). Tests: "Amounts are whole rupiah" (typing, backspace and clear, maximum, leading zero).
- [x] 1.2 `dates.ts`: `todayLocal(now)`, `addDays`, `isRealDate` (2000..2100), "Kemarin", Indonesian day labels. Tests: "Date chips and local dates" (month boundary, leap day, Jakarta versus UTC host, future refused), run with the Asia/Jakarta and `TZ=UTC` projects.
- [x] 1.3 `greeting.ts`. Tests: "Greeting" (boundary hours 3, 4, 10, 11, 14, 15, 17, 18; with and without a name).
- [x] 1.4 `categories.ts`: pure reducers add, rename, archive, restore, move; validation (trim, unique per type case-insensitive, 1..20 chars, max 30, last active category of a type); default list; unknown vault fields preserved. Tests: "Categories live in the vault", "Add and rename categories", "Archive instead of delete", "Order".
- [x] 1.5 `history.ts`: group by day with totals (readable only), search (note, category name, amount digits), filters (type, category, range), sort. Tests: "History grouped by day", "Search and filters on the device".
- [x] 1.6 `csv.ts`: encode, quoting, injection guard, BOM and CRLF, ordering, unreadable count. Tests: "CSV export on the device", "Formula injection protection" (each trigger character, harmless text untouched).
- [x] 1.7 `queue.ts` (pure collapse rules): one op per id, create-then-delete removes, replay result handling (2xx remove, 5xx keep, 4xx drop, 429 keep). Tests: "One pending operation per entry", "Replay is idempotent and ordered" (logic part).

## 2. Client layers

- [x] 2.1 `client/vault.ts`: load, create default with `expected_version` 0 (409 means read), `mutateVault` with re-apply and 3 retries, never overwrite an unreadable vault. DB-backed test with two simulated devices: "First use creates the vault" (two devices), "Vault edits survive concurrent devices" (different names, same name, unreadable vault).
- [x] 2.2 `client/entries.ts`: seal and open with AAD, `saveEntry`, `deleteEntry`, `loadMonth`, `loadAll` with progress, chunked decryption, unreadable entries marked. Tests: round trip against the real API handlers; "Plaintext never leaves the device" (spy on fetch).
- [x] 2.3 `client/queue.ts`: IndexedDB store, enqueue-before-send, replay triggers (`online`, visible, start, backoff), clear on sign-out and both delete actions. Tests: "Queue holds no plaintext", "Queue belongs to the signed-in account", "Rejected entry".
- [x] 2.4 Wire `signOut`, delete data, and delete account in the client to clear the queue, in-memory entries, and the vault copy. Test: "Delete all data and delete account on the client" (queue emptied, fresh start).

## 3. Screens and components

- [ ] 3.1 Numpad component (12 keys, at least 44 px, tokens only) and the Toast action button with a 6 s duration; update the gallery. Tests: component tests and axe in the gallery states.
- [ ] 3.2 Catat screen `/`: greeting, type toggle, amount, numpad, category chips, date chips with the lazy date sheet, note (200), Simpan, ready for the next entry, offline notice. Tests: "Record an entry" (expense, income, note limit, ready for next), "Honest offline limits" (notice, Simpan enabled, categories need a connection).
- [ ] 3.3 Undo after save and after delete. Tests: "Undo after saving" (within the window, expires), "Edit and delete an entry" (delete and undo).
- [ ] 3.4 Riwayat screen `/riwayat`: day groups, month paging, search and filters with progress, pending marks, empty state, edit sheet, unreadable entries. Tests: "History reflects pending changes", "Accessible lists" (signs for income and expense).
- [ ] 3.5 Category settings sheet (add, rename, archive, restore, move up and down) reachable from Catat and Profil. Tests: "Keyboard access".
- [ ] 3.6 Profil additions: "Namamu" field (vault name) and "Ekspor CSV" with the unreadable message. Tests: export download content.
- [ ] 3.7 Tab bar: hide tabs whose routes do not exist (per decision 5).
- [ ] 3.8 Lazy-load the history screen parts, date sheet, and category settings; confirm the `/` bundle.

## 4. End to end and gates

- [ ] 4.1 e2e (Asia/Jakarta and `TZ=UTC`): sign up, record an expense, see it in Riwayat, edit, delete, undo; search and filters.
- [ ] 4.2 e2e: record with the browser offline (`context.setOffline`), see "Menunggu terkirim", go online, the queue empties and the server holds one row; replay twice gives one row.
- [ ] 4.3 e2e: two contexts add different categories at once and both appear; export downloads a file with the expected content and an injected formula note is prefixed with `'`.
- [ ] 4.4 e2e property check: after the full flow the database dump contains no note, amount, category name, or search text (the canary check from `auth-e2ee`, extended).
- [ ] 4.5 axe on every new screen and state (Catat, date sheet, category settings, Riwayat with entries, empty, search, edit sheet); `npm run budget` at or under 150 KiB gzip per route.
- [ ] 4.6 Run all CI gates locally including Trivy on both images; confirm no phrase, token, or plaintext in any log; update README and local notes; write the final report.
