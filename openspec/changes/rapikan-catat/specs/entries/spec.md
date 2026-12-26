# Spec Delta

## ADDED Requirements

### Requirement: The note unfolds when needed
Catat SHALL show the button "Tambah catatan" instead of an open field. Tapping it SHALL unfold the note field in place and focus it. When folded with a note, the button SHALL show the note on one line, cut off when it is too long. Folding SHALL never clear the note.

#### Scenario: Add a note
- **WHEN** the person taps "Tambah catatan", types "bakso", and presses Enter
- **THEN** the field folds, the button shows "bakso", and nothing is saved yet

#### Scenario: Note is saved
- **WHEN** the person then taps "Simpan"
- **THEN** the entry has the note "bakso", and the button shows "Tambah catatan" again

#### Scenario: Save while the field is open
- **WHEN** a note was typed and "Simpan" is tapped without folding the field
- **THEN** the entry has that note

## MODIFIED Requirements

### Requirement: Date chips and local dates
The Catat screen SHALL show one date button that unfolds the date chips "Hari ini", "Kemarin", and "Tanggal lain" in place. "Hari ini" and "Kemarin" SHALL be computed from the device's local calendar date and a "today" value passed in as an argument, not from a global clock inside pure logic. A picked date SHALL be a real calendar date from 2000-01-01 to 2100-12-31 and SHALL NOT be later than today.

#### Scenario: Yesterday in two taps
- **WHEN** the person taps the date button and then "Kemarin"
- **THEN** the chips fold, the button shows "Kemarin", and focus is on the button

#### Scenario: Yesterday across a month boundary
- **WHEN** today is 2027-03-01
- **THEN** "Kemarin" is 2027-02-28, and with today 2028-03-01 it is 2028-02-29

#### Scenario: Local date, not UTC
- **WHEN** the device clock says 2026-12-21 00:30 in Asia/Jakarta (2026-12-20 17:30 UTC)
- **THEN** "Hari ini" is 2026-12-21 whatever the host time zone is

#### Scenario: Future date refused
- **WHEN** the user picks a date after today
- **THEN** the date is not accepted and a gentle message explains that only past and today's dates can be recorded

### Requirement: The chosen date is visible on Catat
The folded date button SHALL always show the chosen date with a calendar icon: "Hari ini", "Kemarin", or the short form. The year SHALL be added only when it is not the current one, and assistive technology SHALL get the full date. For any day but today the button SHALL be highlighted. The three unfolded chips SHALL stay on one line from 360 px. After saving, the form SHALL return to "Hari ini".

#### Scenario: Another day
- **WHEN** Saturday 5 December 2026 is chosen at 360x740
- **THEN** the button shows "Sab, 5 Des", is highlighted, and every number key is above "Simpan"

#### Scenario: Another year
- **WHEN** 30 December 2025 is chosen in 2026
- **THEN** the button shows "30 Des 2025"

#### Scenario: Change it again
- **WHEN** the person unfolds the dates and taps "Tanggal lain" while 5 December is chosen
- **THEN** the calendar opens with 5 December selected
