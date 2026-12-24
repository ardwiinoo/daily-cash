## ADDED Requirements

### Requirement: Amounts are whole rupiah
An entry amount SHALL be a positive integer number of rupiah, at most 9,999,999,999. The numpad SHALL accept digits only, SHALL ignore a leading zero, and SHALL show the amount with `.` as the thousands separator (for example `15.000`). The amount SHALL NOT be stored or computed as a floating-point number.

#### Scenario: Typing an amount
- **WHEN** the user taps 1, 5, 0, 0, 0 on the numpad
- **THEN** the display shows `15.000` and the value to be saved is the integer 15000

#### Scenario: Backspace and clear
- **WHEN** the user has `15.000` and taps backspace once, then clear
- **THEN** the display shows `1.500` and then `0`, and Save is disabled while the amount is 0

#### Scenario: Maximum amount
- **WHEN** the amount is 9.999.999.999 and the user taps another digit
- **THEN** the digit is ignored and the amount stays 9999999999

#### Scenario: Leading zero
- **WHEN** the user taps 0 then 7
- **THEN** the display shows `7`

### Requirement: Record an entry
The Catat screen SHALL let the user save an expense or an income with an amount, a date, a category, and an optional note of at most 200 characters. The type SHALL default to expense. The date SHALL default to the device's local date today. Saving SHALL build the entry content `{v:1, amt, type, cat, note, ts}` (with `cat` being the category id and `ts` the ISO time of saving), encrypt it with a new random nonce and the entry AAD, and upsert it with a client-made random UUID v4 and `occurred_on` equal to the chosen date. The screen SHALL be usable again for the next entry right after saving.

#### Scenario: Save an expense
- **WHEN** the user enters 15000, picks the category "Makan", leaves the date on today, and taps Simpan
- **THEN** one `PUT /api/entries/{id}` is sent whose body has `occurred_on` equal to today's local date and a ciphertext that decrypts to `{v:1, amt:15000, type:"out", cat:<id of Makan>, note:"", ts:<ISO>}`

#### Scenario: Save an income
- **WHEN** the user switches the type to income, enters 2500000, picks "Gaji", and taps Simpan
- **THEN** the decrypted entry has `type:"in"` and `amt:2500000`

#### Scenario: Note limit
- **WHEN** the user types a 201st character into the note
- **THEN** the note stays at 200 characters

#### Scenario: Ready for the next entry
- **WHEN** the entry was saved
- **THEN** the amount resets to 0, the note is empty, the category and date stay, and a toast confirms in Indonesian

#### Scenario: Plaintext never leaves the device
- **WHEN** an entry with the note "bakso" and amount 15000 is saved
- **THEN** no network request body contains `bakso`, `15000`, or the category name

### Requirement: Date chips and local dates
The Catat screen SHALL offer the date chips "Hari ini", "Kemarin", and "Pilih tanggal". "Hari ini" and "Kemarin" SHALL be computed from the device's local calendar date and a "today" value passed in as an argument, not from a global clock inside pure logic. A picked date SHALL be a real calendar date from 2000-01-01 to 2100-12-31 and SHALL NOT be later than today.

#### Scenario: Yesterday across a month boundary
- **WHEN** today is 2027-03-01
- **THEN** "Kemarin" is 2027-02-28, and with today 2028-03-01 it is 2028-02-29

#### Scenario: Local date, not UTC
- **WHEN** the device clock says 2026-12-21 00:30 in Asia/Jakarta (2026-12-20 17:30 UTC)
- **THEN** "Hari ini" is 2026-12-21 whatever the host time zone is

#### Scenario: Future date refused
- **WHEN** the user picks a date after today
- **THEN** the date is not accepted and a gentle message explains that only past and today's dates can be recorded

### Requirement: Undo after saving
After a save the app SHALL show a toast with "Urungkan" for 6 seconds. Tapping it SHALL delete that entry (and cancel a still-queued save of it). Once the toast is gone the entry stays.

#### Scenario: Undo within the window
- **WHEN** the user saves an entry and taps "Urungkan" after 3 seconds
- **THEN** the entry is deleted on the server (or its queued save is dropped) and it does not appear in history

#### Scenario: Toast expires
- **WHEN** 6 seconds pass without a tap
- **THEN** the toast disappears and the entry remains

### Requirement: Edit and delete an entry
The user SHALL be able to change the amount, type, category, date, and note of an existing entry, which re-encrypts it with a new nonce and upserts it under the same id. The user SHALL be able to delete an entry; a toast with "Urungkan" SHALL appear for 6 seconds and tapping it SHALL restore the same entry under the same id.

#### Scenario: Edit keeps the id
- **WHEN** the user changes the amount of an entry from 15000 to 17500
- **THEN** the upsert uses the same id and the decrypted content shows `amt:17500`

#### Scenario: Delete and undo
- **WHEN** the user deletes an entry and taps "Urungkan" within 6 seconds
- **THEN** the entry is back with the same id, amount, category, note, and date

#### Scenario: Entries that cannot be read
- **WHEN** an entry fails to decrypt or has a wrong shape
- **THEN** it is shown as "Catatan tidak bisa dibuka" without amount or note, and it is never counted in any total

### Requirement: Greeting
The Catat screen SHALL greet the user by the local hour: "Selamat pagi" from 04:00 to 10:59, "Selamat siang" from 11:00 to 14:59, "Selamat sore" from 15:00 to 17:59, and "Selamat malam" otherwise. When the vault holds a name the greeting SHALL end with it (for example "Selamat pagi, Dewi"); otherwise only the greeting is shown. The hour SHALL be passed in as an argument.

#### Scenario: Greeting boundaries
- **WHEN** the local hour is 3, 4, 10, 11, 14, 15, 17, 18
- **THEN** the greeting is respectively malam, pagi, pagi, siang, siang, sore, sore, malam

#### Scenario: With and without a name
- **WHEN** the vault name is "Dewi" and the hour is 9, and then the name is empty
- **THEN** the greeting reads "Selamat pagi, Dewi" and then "Selamat pagi"

### Requirement: First use creates the vault
When a signed-in user has no vault, the app SHALL create a default vault `{v:1, name:"", categories:[defaults], subs:[], skips:{}, prefs:{}}`, encrypted and written with `expected_version` 0. If that write conflicts (another device did it first) the app SHALL read the existing vault instead of overwriting it.

#### Scenario: New user
- **WHEN** a new user opens the Catat screen
- **THEN** exactly one vault is created containing the default categories and the screen is usable

#### Scenario: Two devices at first use
- **WHEN** two devices open the app at the same time for a new user
- **THEN** the server holds one vault at version 1 and both devices end up with the same categories

### Requirement: Delete all data and delete account on the client
When the user deletes all data or the account, the app SHALL also delete the offline queue and clear in-memory entries and the vault copy on this device. After deleting all data the next visit SHALL create a fresh default vault.

#### Scenario: Queue is emptied
- **WHEN** the user has two queued operations and confirms "Hapus semua data"
- **THEN** the queue is empty afterwards and nothing is sent to the server later for those entries

#### Scenario: Fresh start
- **WHEN** all data was deleted and the user opens Catat again
- **THEN** a new default vault is created and history is empty
