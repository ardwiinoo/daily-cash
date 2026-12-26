# Proposal

## Why

Typing the amount right away on Catat works well, but the choices between the amount and the number pad are stacked: two rows of categories, a row of dates, and a note field, all with the same weight. Most entries are for today and many have no note, so the least used choices take as much room as the most used one. On a 320x640 phone the number pad is partly hidden behind "Simpan".

## What Changes

- **One row of categories**: the first three in the person's own order plus "Semua". "Semua" unfolds the rest in place, directly below, instead of opening a sheet. "Kelola kategori" moves into the unfolded part.
- **One quiet row for details**: a date button that says "Hari ini" and a button "Tambah catatan". Each unfolds its choices in place: the three date chips, or the note field.
- Only one part is unfolded at a time, and a choice folds it again.
- A folded row always shows what was chosen. A date other than today is highlighted, so an entry is not saved on the wrong day by accident.
- The whole form fits on a 320x640 phone without scrolling.
- Unchanged: greeting, Keluar/Masuk, "Pindai", the amount, the number pad, "Simpan", the calendar, and how entries are saved.

**Cost**: "Kemarin", and a category that is not among the first three, take two taps instead of one.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `entries`: the date choices and the note are folded into one row and unfold in place.
- `responsive-layout`: Catat shows one row of categories, unfolds the rest in place, and fits a smaller phone.

## Out of scope

- Sorting categories by how often they are used. Buttons would change places by themselves, and the person can already choose the order in "Kelola kategori".
- Changes to other screens, the edit sheet, or the scan review sheet.

## Prerequisites

`pindai-struk` merged first: both change the Catat screen.
