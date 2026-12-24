## ADDED Requirements

### Requirement: History grouped by day
The Riwayat screen SHALL list entries grouped by `occurred_on`, newest day first, newest entry first inside a day, with a heading per day ("Hari ini", "Kemarin", otherwise the date in Indonesian such as "Sabtu, 20 Des 2026") and the day's income and expense totals. Totals SHALL only count readable entries. Entries SHALL be loaded one month at a time with a "Muat bulan sebelumnya" control.

#### Scenario: Grouping and order
- **WHEN** entries exist on 2026-12-20 (two) and 2026-12-18 (one)
- **THEN** two day groups appear, 20 Des first, with the two entries newest first

#### Scenario: Day totals
- **WHEN** a day has an expense of 15000, an expense of 20000, and an income of 100000
- **THEN** that day shows expense 35.000 and income 100.000

#### Scenario: Month paging
- **WHEN** the user has entries in December and November
- **THEN** only December loads at first and "Muat bulan sebelumnya" loads November

#### Scenario: Empty state
- **WHEN** there are no entries
- **THEN** a gentle empty message with a link to the Catat screen appears

### Requirement: Search and filters on the device
Search SHALL match the note text and the category name, case-insensitively, and the amount when the query is digits (with or without `.`), on the device after decryption. Filters SHALL cover type (all, expense, income), category, and a date range. Search and filters SHALL combine. Searching SHALL first load all remaining pages from the server (at most 50,000 entries, 500 per request), showing progress, and SHALL never send the query to the server.

#### Scenario: Search by note
- **WHEN** the query is "bakso" and one entry has the note "Bakso Pak Joko"
- **THEN** only that entry is shown

#### Scenario: Search by amount
- **WHEN** the query is "15.000" or "15000"
- **THEN** entries with amount 15000 are shown

#### Scenario: Combined filters
- **WHEN** the type is expense, the category is Makan, and the range is 2026-12-01 to 2026-12-31
- **THEN** only entries matching all three are shown

#### Scenario: The query stays on the device
- **WHEN** the user searches for "rahasia"
- **THEN** no network request contains `rahasia`

#### Scenario: Loading everything
- **WHEN** an account holds 1,200 entries and the user starts a search
- **THEN** pages of 500 are requested until all 1,200 are loaded, progress is shown, and results appear after decryption

### Requirement: History reflects pending changes
Entries that are queued but not yet confirmed by the server SHALL appear in history (marked "Menunggu terkirim") and queued deletions SHALL be hidden.

#### Scenario: Offline entry is visible
- **WHEN** an entry is saved while offline
- **THEN** it appears in today's group marked "Menunggu terkirim" and the mark disappears after it is sent

#### Scenario: Offline delete
- **WHEN** an entry is deleted while offline
- **THEN** it disappears from history at once and is deleted on the server when the connection returns

### Requirement: Accessible lists
Every day group SHALL have a heading, every entry SHALL be a reachable control that opens edit, and amounts SHALL not rely on color alone to show income or expense (a text sign or label is present).

#### Scenario: Axe
- **WHEN** axe runs on the history screen with entries, with the empty state, with search results, and with the edit sheet open
- **THEN** there are no WCAG A or AA violations

#### Scenario: Income versus expense without color
- **WHEN** an income and an expense are listed
- **THEN** each amount carries a "+" or "−" sign and the text "masuk" or "keluar" for screen readers
