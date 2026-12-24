## Purpose

Bring existing records into Kas Harian from a CSV file (a v2 export or a v3 export), entirely on the device, with a preview, duplicate protection, and no readable data on the server.

## ADDED Requirements

### Requirement: Import reads v2 and v3 CSV files
The system SHALL read a CSV file chosen on the device, matching the columns `tanggal`, `jenis`, `kategori`, `jumlah`, `catatan` by name (any order, case-insensitive) and ignoring other columns. It SHALL accept a UTF-8 byte-order mark, CRLF or LF line ends, and quoted cells. A file without all five required columns, an empty file, a file over 5 MiB, or a file with more than 50.000 data rows SHALL be refused with a plain explanation and nothing saved.

#### Scenario: v3 export
- **WHEN** the user picks a file made by the v3 export
- **THEN** every row is recognized and the preview counts them

#### Scenario: v2 export with extra columns
- **WHEN** the file has the header `tanggal,jenis,kategori,jumlah,catatan,waktu,sumber,langganan,periode,id`
- **THEN** the five required columns are read and the others are used only as described in the other requirements

#### Scenario: Missing column
- **WHEN** the header has no `jumlah` column
- **THEN** the sheet says which column is missing and offers no import

#### Scenario: Too large
- **WHEN** the file is larger than 5 MiB or has more than 50.000 rows
- **THEN** the sheet refuses it and says the limit

### Requirement: Each row is validated and invalid rows are reported
The system SHALL accept a row only when `tanggal` is a real calendar date (`YYYY-MM-DD`, year 2000 to 2099), `jenis` is `masuk` or `keluar`, `jumlah` is a whole number of rupiah from 1 up to the app limit (digits only), and `kategori` is not empty. A note longer than 200 characters SHALL be cut to 200. Invalid rows SHALL be skipped and listed by row number and reason in the preview; they SHALL NOT stop valid rows from being imported.

#### Scenario: Invalid rows are skipped
- **WHEN** a file has 10 rows and 2 have an impossible date or a zero amount
- **THEN** the preview shows 8 ready rows and lists the 2 skipped rows with their row numbers and reasons

#### Scenario: Whole number only
- **WHEN** an amount is written as `15.5` or `15.000`
- **THEN** that row is reported as invalid and is not guessed at

#### Scenario: Long note
- **WHEN** a note has 250 characters
- **THEN** the row is imported with the first 200 and the preview mentions how many notes were cut

### Requirement: Formula guards from export are removed on import
The system SHALL remove the single leading apostrophe that the export adds before a text cell starting with `=`, `+`, `-`, `@`, tab, or carriage return, so exporting and importing again returns the original text. A cell that starts with an apostrophe in any other way SHALL be kept as written.

#### Scenario: Round trip
- **WHEN** a note `=SUM(A1)` is exported and the file is imported into an empty account
- **THEN** the imported note is `=SUM(A1)`

#### Scenario: Ordinary apostrophe
- **WHEN** a note is `'oke`
- **THEN** it is imported as `'oke`

### Requirement: Preview before anything is saved
The system SHALL show a preview before saving: the number of rows ready, duplicates, and invalid rows, the date range, the totals of income and expenses of the ready rows, and the categories that would be created. Nothing SHALL be saved until the user confirms. The sheet SHALL also state that v2 subscription bills are not in the file, so balances of past months may look higher than in v2.

#### Scenario: Cancel
- **WHEN** the user closes the sheet at the preview
- **THEN** no entry and no category is created

#### Scenario: Subscription notice
- **WHEN** the preview is shown
- **THEN** it explains that v2 subscription bills are not part of the CSV and that subscriptions can be added again in Langganan

### Requirement: Duplicates are not imported twice
The system SHALL give a row with a valid `id` an entry id derived from that `id` and the account, so importing the same row again addresses the same record. A row whose derived id already exists SHALL be a duplicate. A row without a usable `id` SHALL be a duplicate when an existing record has the same date, type, category, amount, and note; each existing record SHALL match at most one row. Records that cannot be opened SHALL be counted and mentioned, because they cannot be compared.

#### Scenario: Same file twice
- **WHEN** the user imports a v2 file and then imports the same file again
- **THEN** the second preview shows every row as a duplicate and confirming adds nothing

#### Scenario: Rows without id
- **WHEN** an account already holds one expense "Makan 15000 bakso" on 20 Dec and the file has that row twice
- **THEN** one row is a duplicate and one is ready, because each existing record matches at most one row

#### Scenario: No collision across accounts
- **WHEN** two accounts import the same v2 file
- **THEN** both succeed and neither overwrites the other's records

### Requirement: Categories are mapped by name
The system SHALL match `kategori` to an existing category of the right type by name, ignoring case and surrounding spaces. A name with no match SHALL create a category of that type (income or expense) with that name cut to 20 characters, up to the limit of 30 categories; beyond the limit the row SHALL use "Lainnya". Creating categories SHALL need a connection.

#### Scenario: Existing category
- **WHEN** a row says `makan` and the user has the category Makan
- **THEN** the row uses Makan and no category is created

#### Scenario: New category
- **WHEN** a row says `Kopi` and no such category exists
- **THEN** the preview lists Kopi as new and confirming creates it once for all rows that use it

#### Scenario: Too many categories
- **WHEN** creating the new names would exceed 30 categories
- **THEN** the remaining rows are put in "Lainnya" and the preview says so

### Requirement: Imported rows are real records
The system SHALL save each ready row as an encrypted entry with the date, type, category, amount, and note from the file, using `waktu` as the time of saving when it is a valid timestamp and the time of import otherwise. Rows marked `sumber=langganan` SHALL be saved as ordinary records without a subscription link.

#### Scenario: Import appears in Riwayat and Ringkasan
- **WHEN** the user confirms an import with an income row and an expense row in December
- **THEN** both appear in Riwayat for their dates and the Ringkasan totals include them

#### Scenario: Nothing readable on the server
- **WHEN** an import has finished
- **THEN** a dump of the database holds no amount, category name, or note from the file

#### Scenario: Subscription row from v2
- **WHEN** a row has `sumber=langganan` and `langganan=Netflix`
- **THEN** it is saved as an ordinary expense with its own category and note, and no subscription is created

### Requirement: Imports use the normal save path and respect limits
The system SHALL send imported entries through the same offline queue and server routes as Catat, so the server receives only ciphertext and minimal metadata. An import that would take the account above 50.000 records SHALL be refused with a plain explanation and nothing saved.

#### Scenario: Account limit
- **WHEN** the account has 49.990 records and the file has 20 ready rows
- **THEN** the import is refused with a plain explanation and nothing is saved

### Requirement: Progress and interruptions are safe
The system SHALL show progress while saving and SHALL keep the sheet open until saving ends. Because ids are stable, an interrupted import SHALL be completed by importing the same file again without duplicates. The final message SHALL say how many records were added, how many were duplicates, and how many rows were skipped, without printing any note, category, or amount in logs.

#### Scenario: Interrupted
- **WHEN** the connection drops halfway through an import and the user imports the same file again
- **THEN** only the missing rows are added and the final count of records equals the number of ready rows

#### Scenario: Finished
- **WHEN** an import completes
- **THEN** a toast says how many were added and how many were skipped

### Requirement: Import is reachable and accessible
The system SHALL offer "Impor CSV" on Profil, load its code only when opened, use sheets and toasts instead of browser dialogs, have no axe violations at WCAG A and AA in each state (choose file, preview, progress, result, error), and keep the initial JavaScript of every route within the budget.

#### Scenario: Accessibility
- **WHEN** the sheet is shown in each state
- **THEN** axe reports no violations

#### Scenario: Lazy code
- **WHEN** Profil is opened without using import
- **THEN** the import code is not loaded
