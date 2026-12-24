## Context

`auth-e2ee` gives us: key derivation, AES-GCM envelopes with entry and vault AAD, a non-extractable key in IndexedDB, `GET/PUT /api/vault` (versioned), `GET /api/entries` (range and keyset paging, 500 per page), `PUT/DELETE /api/entries/{id}` (idempotent upsert, any UUID version, 4 KB limit, 50,000 per account), sessions, and the Profile screen with the delete-data and delete-account sheets. There is no entry UI, no vault content yet, and no client state layer. Everything below runs on the device; the server needs no change.

## Decisions

### Data shapes

- **Entry content (v:1)** is the shape already fixed by the `crypto` spec: `{v, amt, type, cat, note, ts, sub?}`. This change writes `cat` as the **category id**, not its name, so renames and archiving never orphan history. `ts` is the ISO time of saving (used only to order entries within a day). `occurred_on` (server metadata) is the chosen local date.
- **Vault content (v:1)** gains the first real fields: `{v:1, name, categories: Category[], subs:[], skips:{}, prefs:{}}`. `target`, `catTargets`, `alerts` appear with `ringkasan-target`; unknown fields are preserved on every write so later changes and older clients never drop each other's data.
- **Category** = `{id, name (1..20), type: "out"|"in"|"both", archived, order}`. Ids are 8 random base36 characters generated on the device. At most 30 categories (about 3 KB of the 64 KB vault).
- **Entry ids** for normal entries are `crypto.randomUUID()` (version 4). Subscription entries (next change) use their deterministic version-8 ids; the server already accepts both.
- **Money** is an integer in a safe-integer range, capped at 9,999,999,999 in the UI. All formatting goes through one `formatRupiah` (`.` thousands) and one `parseDigits`.

### Client layers (all pure where possible)

- `src/lib/domain/money.ts`, `dates.ts` (`todayLocal(now: Date)`, `addDays`, `isRealDate`, labels in Indonesian), `greeting.ts`, `categories.ts` (pure reducers: add, rename, archive, restore, move, with validation), `history.ts` (group by day, totals, search and filters), `csv.ts` (encode, injection guard), `queue.ts` (collapse rules). No React, no clock, no storage imports; each takes "today" or the hour as an argument.
- `src/lib/client/vault.ts`: `loadVault()`, `mutateVault(fn)` which reads, applies the pure function, writes with `expected_version`, and on a 409 re-reads and re-applies up to 3 times (this is what makes two devices merge: the function is re-run against fresh content). First use creates the default vault with `expected_version: 0`; a 409 there means "read the existing one".
- `src/lib/client/entries.ts`: encrypt and decrypt with the stored `CryptoKey`, `saveEntry`, `deleteEntry`, `loadMonth`, `loadAll` (paging 500 until `next_cursor` is null).
- `src/lib/client/queue.ts`: IndexedDB store `kas-queue` keyed by entry id; `enqueue`, `collapse`, `replay`, `clear`.
- The identity needed for AAD (`user_id`) comes from `GET /api/auth/session` once per page load and is kept in memory.

### Offline queue

- Every save, edit, and delete writes to the queue first, then tries to send. The queue key is the entry id, so there is naturally at most one op per entry; "create then delete" removes the record. Records hold only ciphertext (base64), `occurred_on`, `key_version`, kind, and a timestamp. `occurred_on` is already server-visible metadata.
- Replay triggers: `online`, `visibilitychange` to visible, app start, and a timer with backoff (5 s, 15 s, 60 s, then every 60 s) while the queue is not empty. Sequential, one at a time, 2xx removes, network error or 5xx or 429 keeps, other 4xx drops and tells the user.
- The history view merges server entries with the queue (queued puts shown with "Menunggu terkirim", queued deletes hidden). The queue is cleared on sign-out, sign-out-everywhere, delete data, and delete account.
- Only entries are queued. Category edits need a connection, by decision, because a vault write needs `expected_version` and cannot be replayed blindly.
- **Why no Service Worker:** the roadmap places caching in `poles`. Without it, offline means "the open screen keeps working" and the notice says so.

### History and search

- Month-at-a-time loading uses `from`/`to` on `GET /api/entries`. Decryption happens in a small batch loop (chunks of 200 with `await` between chunks) so the UI stays responsive; AES-GCM on 50,000 small blobs is well within a few seconds on a mid-range phone, and search shows progress.
- Search normalizes with `toLocaleLowerCase("id-ID")` and strips `.` from digit queries. Filters (type, category, date range) combine with search. Decrypted entries live in memory only (never persisted), and are dropped on sign-out.
- Unreadable entries render as "Catatan tidak bisa dibuka" and are excluded from totals and export.

### Screens and components

- `/` becomes Catat: greeting, type toggle (Keluar / Masuk), amount display, **Numpad** (new component, 12 keys, each at least 44 px with token sizes), category chips (existing `Chip`), date chips (existing `Chip`) with "Pilih tanggal" opening a lazily loaded sheet containing `<input type="date" max=today>`, a note field (200 chars), and Simpan.
- `/riwayat`: search field, filter chips, day groups, load-previous-month button, empty state. Tapping an entry opens an edit sheet (same fields plus Hapus).
- Category settings: a lazily loaded sheet from Catat ("Atur kategori") and from Profil. Move up/down are buttons.
- Toast gets an optional action button ("Urungkan") and a 6 s duration; the live region stays always present for screen readers. Undo is available only while the toast shows.
- Export: button "Ekspor CSV" on Profil. Build in memory, download through a `Blob` and an object URL, revoke it afterwards.
- The tab bar already lists five tabs. Routes for Ringkasan and Langganan do not exist yet and would 404; this change hides tabs whose routes do not exist (a `built` flag per tab) until their changes land. *(Needs your answer; see below.)*
- All CSS uses tokens; no new hex or pixel values outside `tokens.css` (new tokens for the numpad key size and day-group spacing if needed).

### CSV

- Header `tanggal,jenis,kategori,jumlah,catatan`, UTF-8 BOM, CRLF, `,` separator. Injection guard prefixes `'` to text cells that start with `=`, `+`, `-`, `@`, tab, or CR; then standard quoting (wrap in `"` when the cell has `,`, `"`, CR, or LF; double inner quotes). `jumlah` and `tanggal` are never touched. Order: date then `ts`.
- The v3 export is the format `impor-csv` will read back; the v2 export header is not known to this change. `impor-csv` will need a sample v2 file from you.

### Greeting

- Pure function `greeting(hour, name)`. Bands: 04:00 to 10:59 pagi, 11:00 to 14:59 siang, 15:00 to 17:59 sore, otherwise malam. The name comes from `vault.name`; it is edited in Profil ("Namamu") and is empty by default.

## Security impact

- No new server surface. Every entry and vault write uses the existing envelope code and AAD; no plaintext (amount, category, note, search text, CSV) goes to the server, logs, or the offline queue.
- The offline queue is IndexedDB ciphertext only; it is wiped on sign-out and on both delete actions so a shared browser never replays another account's data. A queued op sent after the session expired gets 401 and stays queued until a new sign-in of the same account; because the queue is cleared on sign-out, a different account cannot receive it.
- CSV formula injection is blocked at export time; the file is generated locally and never uploaded.
- In-memory decrypted entries are dropped on sign-out; nothing decrypted is persisted.
- The category vault merge re-applies a pure function to fresh content, so a stale device cannot silently erase another device's change; an unreadable vault is never overwritten.
- No new Service Worker, so there is no new cache that could hold user data.

## Alternatives rejected

- **Store the category name in the entry (`cat` as text).** Simplest, but rename and merge would need rewriting every entry (many re-encryptions and a race with other devices). Ids avoid that.
- **A server-side search or category field.** Breaks the "server never sees readable data" rule.
- **Queue category edits too.** A vault write is a read-modify-write with a version; replaying a stale vault would overwrite another device. Entries are independent rows, so only they are queued.
- **Persist decrypted entries locally for faster start.** Leaves plaintext on disk (also after sign-out on a shared device). Rejected; start decrypts from the server again.
- **Float amounts or `Intl` parsing of user input.** Amounts are digit strings turned into integers; never parsed from locale text.
- **Drag-and-drop only for ordering.** Not keyboard accessible; buttons are the primary control.

## Risks

- Searching 50,000 entries decrypts them all on the device; on a slow phone this takes seconds. Chunked decryption and a progress message mitigate it. The realistic account size is far smaller.
- IndexedDB can be cleared by the browser under storage pressure; a queued but unsent entry could then be lost. The offline notice tells people to reconnect soon.
- The first-run vault creation races between two devices; the `expected_version: 0` conflict path handles it and is tested.
- The numpad and chips add JS to `/`; they are small, and history, the date picker, and category settings are lazy so `/` stays under 150 KiB gzip. The budget gate verifies it.

## Migration plan

None: no schema or server change. The vault format only gains fields; older clients keep unknown fields on write (the `mutateVault` function never drops what it does not understand).

## [OWNER] steps

None are required for deploy (no new variable, no migration). After merge, check on your phone: record, undo, edit, delete, a record with airplane mode on and off, and the CSV opening in your spreadsheet app.

## Decisions I need from you before apply

1. **Default categories** (names above, no icons/emoji in the first version, color via the pastel palette cycling by order). Add or change names? Do you want icons now (emoji or a small set) or later?
2. **`cat` stores the category id** (not the name). OK?
3. **Maximum amount** 9,999,999,999 (about 10 billion rupiah).
4. **Undo window** of 6 seconds for save and for delete.
5. **Tab bar** hides Ringkasan and Langganan until their routes exist (otherwise they 404). Or keep all five now?
6. **Name for the greeting** is optional and set in Profil; empty by default. Or ask once at first use?
7. **Future dates** are not allowed. Is that right, or should planned future entries be possible? (Subscriptions cover recurring future charges separately.)
8. **CSV columns** `tanggal,jenis,kategori,jumlah,catatan`, with BOM. For `impor-csv` I will need a sample of the **v2 export header and one row** (synthetic) to define the import mapping.
9. **Archiving the earlier changes**: `deploy-wiring`, `split-workflows`, and `auth-e2ee` are merged but not archived, so `openspec/specs/` still lacks `auth`, `crypto`, and `data-api`. Want a small archive PR first (the roadmap says archive after merge), or after this change?
