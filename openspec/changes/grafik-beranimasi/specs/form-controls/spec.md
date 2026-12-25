# Spec Delta

## Purpose

Defines the app's own controls for picking a date, a time, a choice, a filter, or a file, so that they look and behave the same on every device and can be used by touch and keyboard.

## ADDED Requirements

### Requirement: Dates are picked in a calendar
A date field SHALL show its date in words and open a month calendar in a sheet. Tapping a day SHALL choose it and close the calendar. Days outside the allowed range SHALL be disabled. The chosen day and today SHALL be marked by more than color. Days SHALL be at least 44 px high and wide at 320 px screen width.

#### Scenario: Pick a day
- **WHEN** the person opens "Tanggal" and taps 10 in December 2026
- **THEN** the calendar closes and the field reads "Kamis, 10 Des 2026"

#### Scenario: Future day
- **WHEN** today is 12 December 2026 and the date of an entry is changed
- **THEN** 13 December is disabled and the next month cannot be opened

#### Scenario: Far away month
- **WHEN** the person taps the month name in the calendar
- **THEN** the twelve months are shown with a way to change the year, and tapping one opens it

#### Scenario: Optional date
- **WHEN** an optional date such as "Berakhir" is set
- **THEN** the calendar offers "Kosongkan", which clears it

### Requirement: The calendar works with a keyboard
In the calendar the arrow keys SHALL move by a day or a week, Page Up and Page Down by a month, and Home and End to the ends of the week. Enter SHALL choose, and Esc SHALL close without a change. Focus SHALL return to the field.

#### Scenario: Across a month
- **WHEN** 1 December 2026 has focus and the left arrow is pressed
- **THEN** 30 November 2026 has focus and November is shown

#### Scenario: Esc inside another sheet
- **WHEN** the calendar was opened from the sheet "Ubah catatan" and Esc is pressed
- **THEN** only the calendar closes, the date is unchanged, and focus is on the date field

### Requirement: Long choices open a list
A choice with more than three options SHALL be a field that shows the current option and opens a list in a sheet. Tapping an option SHALL choose it and close the list. The current option SHALL be marked by a check and have focus on opening.

#### Scenario: Change a category
- **WHEN** the person opens "Kategori" in "Ubah catatan" and taps "Transport"
- **THEN** the list closes and the field reads "Transport"

#### Scenario: Keyboard
- **WHEN** the list is open and the down arrow and Enter are pressed
- **THEN** the next option is chosen

### Requirement: Few choices are chips
A choice with two or three fixed options SHALL show all options as chips, of which exactly one is selected.

#### Scenario: Billing cycle
- **WHEN** "Tambah langganan" opens
- **THEN** "Tiap bulan" and "Tiap tahun" are both visible and "Tiap bulan" is selected

### Requirement: Time is picked from hours and minutes
The reminder time SHALL be picked in a sheet with 24 hours and minutes in steps of 5, and confirmed with "Pakai jam ini". A stored minute outside these steps SHALL remain available.

#### Scenario: Pick a time
- **WHEN** the person picks 19 and 30 and taps "Pakai jam ini"
- **THEN** the field reads "19.30" and saving stores 19:30

#### Scenario: Stored odd minute
- **WHEN** the stored time is 19:07
- **THEN** minute 07 is offered and selected

### Requirement: Riwayat has a filter sheet
Riwayat SHALL offer a button "Filter" that opens a sheet with category, start date, and end date. Changes SHALL apply at once. Every active filter SHALL be shown as a chip on the screen that removes only itself, and the button SHALL show how many are active.

#### Scenario: Filter by category
- **WHEN** the person picks "Makan" in the filter and closes the sheet
- **THEN** only entries of Makan are listed, the button reads "Filter (1)", and a chip "Makan" is shown

#### Scenario: Remove one filter
- **WHEN** a category and a start date are active and the chip of the category is tapped
- **THEN** the category filter is gone and the start date still applies

#### Scenario: Range that contradicts itself
- **WHEN** the start date is 10 December
- **THEN** days before 10 December are disabled for the end date

### Requirement: Switches and files have own controls
Turning the reminder on or off SHALL use a switch with its text as part of the touch area. Choosing a CSV file SHALL use a button in the app's style. Both SHALL show keyboard focus and keep their names for assistive technology.

#### Scenario: Switch
- **WHEN** the text "Nyalakan pengingat harian" is tapped
- **THEN** the switch changes and is announced as on or off

#### Scenario: File button
- **WHEN** the keyboard focus is on "Pilih file CSV"
- **THEN** a visible focus outline surrounds the button and Enter or Space opens the file dialog

### Requirement: No native pickers remain
The app SHALL NOT use the browser's own select, date, or time controls.

#### Scenario: Scan
- **WHEN** the source files are scanned
- **THEN** no select element and no date or time input is found
