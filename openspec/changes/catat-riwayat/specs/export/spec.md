## ADDED Requirements

### Requirement: CSV export on the device
The user SHALL be able to export all entries as a CSV file from the Profile or Riwayat screen. The file SHALL be built in the browser after decrypting; the server SHALL receive no request that contains the file or any decrypted value. The file SHALL be UTF-8 with a byte order mark, use `,` as separator and CRLF line endings, and have the header `tanggal,jenis,kategori,jumlah,catatan`. `tanggal` SHALL be `YYYY-MM-DD` (the `occurred_on` date), `jenis` SHALL be `masuk` or `keluar`, `kategori` SHALL be the category name (archived ones included), `jumlah` SHALL be the integer rupiah without separators, and rows SHALL be ordered by date then time of saving. Unreadable entries SHALL be left out and counted in a message.

#### Scenario: Header and rows
- **WHEN** the account holds an expense of 15000 in "Makan" with the note "bakso" on 2026-12-20 and an income of 2500000 in "Gaji" on 2026-12-01
- **THEN** the file is `tanggal,jenis,kategori,jumlah,catatan` followed by `2026-12-01,masuk,Gaji,2500000,` and `2026-12-20,keluar,Makan,15000,bakso`

#### Scenario: Quoting
- **WHEN** a note contains a comma, a double quote, or a line break
- **THEN** the cell is wrapped in double quotes and inner quotes are doubled

#### Scenario: Nothing leaves the device
- **WHEN** the export runs
- **THEN** no network request carries any decrypted value or the file

#### Scenario: Unreadable entries
- **WHEN** 2 entries cannot be decrypted
- **THEN** they are not in the file and the user is told "2 catatan tidak bisa dibuka dan tidak ikut diekspor"

### Requirement: Formula injection protection
Any text cell (`kategori` or `catatan`) that begins with `=`, `+`, `-`, `@`, a tab, or a carriage return SHALL be prefixed with a single quote `'` so spreadsheet programs do not run it as a formula. The numeric `jumlah` and the `tanggal` SHALL never be altered by this rule.

#### Scenario: Formula note
- **WHEN** a note is `=HYPERLINK("http://evil.example","x")`
- **THEN** the cell is `"'=HYPERLINK(""http://evil.example"",""x"")"`

#### Scenario: Each trigger character
- **WHEN** notes start with `=`, `+`, `-`, `@`, a tab, and a carriage return
- **THEN** each is prefixed with `'`

#### Scenario: Harmless text is untouched
- **WHEN** a note is "makan siang - bakso"
- **THEN** it is exported unchanged
