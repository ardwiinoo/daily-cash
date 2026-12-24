# Proposal

## Why

v3 starts empty and has no server-to-server migration (PRD decision D7): the data is encrypted per user, so the server cannot convert it. People who used v2 need a way to bring their history over, and people moving between v3 accounts or restoring a backup need the same. The CSV export already exists; the import is the missing half.

## What Changes

- **Import CSV (F19):** a new "Impor CSV" action on Profil opens a sheet where the user picks a file, sees a preview (what will be added, what is a duplicate, what is invalid, which categories will be created), confirms, and watches progress. Everything is parsed, checked, and encrypted on the device; the server only receives ciphertext through the existing entry routes.
- Accepts the v3 export format (`tanggal,jenis,kategori,jumlah,catatan`) and the v2 export (the same five columns plus `waktu,sumber,langganan,periode,id`). Columns are matched by name; unknown columns are ignored.
- **Duplicate detection:** rows with a v2 `id` get a deterministic entry id per account, so importing the same file twice adds nothing. Rows without an id are matched against existing records by date, type, category, amount, and note.
- Rows marked `sumber=langganan` in v2 files are imported as ordinary expenses, as written. v2 subscription bills are otherwise virtual and are not in the CSV (PRD section 10.3); the sheet says so.
- Unknown category names create categories (up to the limit of 30), otherwise the row goes to "Lainnya".
- Export now also guards against formula injection in a way the importer reverses, so an export imports back unchanged.

## Capabilities

### New Capabilities
- `import`: reading a CSV on the device, validating rows, previewing, de-duplicating, mapping categories, and saving real records.

### Modified Capabilities
(none. The export format does not change.)

## Out of scope

- Migrating v2 subscriptions, targets, or settings (PRD section 10.3: v3 starts those empty).
- Other file formats (XLSX, bank statements), semicolon-separated files, or number formats with thousands separators.
- Server-side import, or any route change.
- Reminders (`pengingat`) and PWA polish (`poles`).

## Prerequisites

- `catat-riwayat` merged (entries, categories, offline queue, export).

## Impact

- Client only. New pure module `src/lib/domain/import-csv.ts`, a client layer `src/lib/client/import.ts`, a lazy `ImportSheet`, and an entry on Profil. No schema, route, or dependency changes.
- Initial JS per route must stay at or under 150 KiB gzip; `/profil` is at 146.8 KiB, so the sheet and parser load only when opened.
- Vault content may gain categories created by the import.
