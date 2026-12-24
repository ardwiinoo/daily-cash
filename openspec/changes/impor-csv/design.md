# Design

## Context

See proposal.md. The export (`src/lib/domain/csv.ts`) writes `tanggal,jenis,kategori,jumlah,catatan` with a BOM and CRLF, and guards formula characters with a leading apostrophe. Entries are `{v:1, amt, type, cat, note≤200, ts, sub?}` sealed by `sealEntry` and sent through the offline queue; the server accepts an idempotent PUT for any UUID v1 to v8 and caps accounts at 50.000 entries and ciphertext at 4096 bytes. `/profil` is at 146.8 KiB of 150, so everything new is lazy. The v2 sample header has ten columns (`waktu,sumber,langganan,periode,id` after the five required ones); the owner marked the sample as "probably like this", so the parser is tolerant rather than strict.

## Goals / Non-Goals

**Goals:** a pure, tested parser and planner; safe re-import; no readable data on the server; no new dependency.

**Non-Goals:** v2 subscriptions or settings, other formats, locale-formatted numbers, a server route.

## Decisions

1. **Own small RFC 4180 parser** (quotes, doubled quotes, CRLF/LF, BOM, embedded newlines), not a library. About 40 lines, no dependency and no bundle cost; unit-tested against the export's own output. Alternative: a CSV library (extra supply-chain surface and bytes for a trivial grammar).
2. **Pure planner** `planImport({text, today?, cats, existing, userId, ...})` in `src/lib/domain/import-csv.ts` returns rows, duplicates, invalid rows with reasons, new categories, and totals. No clock, no React, no crypto. The id derivation is injected, so unit tests stay synchronous.
3. **Entry id = SHA-256 of `kas/import/v1|<user_id>|<v2 id>` shaped as UUID version 8**, the same pattern as `subEntryId`. Reusing the v2 id directly could collide with another account's records because the entry id is a global primary key. Rows without an id get a random id and are de-duplicated by fingerprint `date|type|category-name-folded|amount|note` as a multiset against existing records, so two genuine identical rows in one file are both kept when the account has none.
4. **Categories are resolved before saving.** New names are added in one `mutateVault` call (retries on conflict, never overwrites an unreadable vault) and only then are entries sealed, so no entry points to a missing category. If the vault step fails, nothing is saved. Rows keep their order. Alternative: create categories lazily per row (many vault writes, partial states).
5. **Saving goes through the existing queue** (`app.save`) in chunks of 25 with progress, so it is offline-tolerant and survives a reload; the sheet still asks for a connection to start because category creation needs one. The 50.000-record cap is checked from the loaded account size before confirming.
6. **Duplicate comparison loads all entries** with `loadAll` (progress shown), as the balance already does. Unreadable records are counted and mentioned.
7. **Notes:** strip one leading apostrophe only when followed by `=`, `+`, `-`, `@`, tab, or CR (exact inverse of `textCell`); cut to 200 characters; `waktu` is used as the record time only when it parses as an ISO timestamp.
8. **Strict numbers.** Digits only, 1 to the app maximum. `15.000` is ambiguous across locales, so it is reported as invalid instead of guessed. Alternative: auto-detect separators (risk of a 1000x error on money).
9. **UI:** `ImportSheet` is a `LazySheet` opened from Profil; states: choose, preview, saving, done, error. Strings are in Indonesian and gentle. Colors and sizes use tokens only.

## Risks / Trade-offs

- [The v2 format differs from the sample] → matching by column name with extra columns ignored, plus a clear message for a missing column; the owner can attach a real (synthetic) file for the e2e fixture.
- [Large files freeze the UI] → parse and plan in chunks that yield to the event loop; the limits are 5 MiB and 50.000 rows.
- [Category explosion from messy v2 names] → cap at 30 and fall back to "Lainnya"; the preview lists new names before confirming.
- [Duplicates cannot be found against unreadable records] → counted and mentioned.
- [v2 subscription rows imported as plain expenses may look doubled once the user adds subscriptions and marks months paid] → the sheet explains this; marking a month paid in Langganan creates a separate record, so the user can delete the imported one from Riwayat.

## Migration Plan

Client only; no schema change. Rollback is a normal redeploy; imported records are ordinary entries.
