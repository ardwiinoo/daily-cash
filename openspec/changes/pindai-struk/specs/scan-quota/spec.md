# Spec Delta

## Purpose

Limits how many receipts can be scanned per day, for everyone together and per user, so that one person cannot use up the shared allowance and costs stay predictable.

## ADDED Requirements

### Requirement: Shared and per-user daily limits
The system SHALL allow at most `SCAN_DAILY_CAP` (default 25) scans per day for all users together and at most `SCAN_USER_DAILY_CAP` (default 3) per user. Taking a scan SHALL check and raise both counts in one atomic step: either both rise by one or neither changes. When both are used up, the shared limit SHALL be reported.

#### Scenario: Concurrent requests
- **WHEN** 50 requests by 50 users arrive at once with a cap of 25
- **THEN** exactly 25 are granted and the shared count is 25

#### Scenario: One user, many requests
- **WHEN** one user sends 10 requests at once with a user cap of 3
- **THEN** exactly 3 are granted, and both the user's and the shared count are 3

#### Scenario: Invalid settings
- **WHEN** a cap is not a whole number of zero or more
- **THEN** the default is used and a warning is logged

### Requirement: The day is a Jakarta day
The day SHALL be computed in the database in the zone `Asia/Jakarta`, whatever the zone of the server or the user. Counts SHALL start again at midnight there.

#### Scenario: Around midnight
- **WHEN** a user's third scan is at 23:59 Jakarta time on 26 December 2026 (16:59 UTC) and the next at 00:00 (17:00 UTC)
- **THEN** the next is granted and the counts for 27 December are 1

### Requirement: One scan counts once and failures are given back
A scan SHALL count once however many models are tried. When every attempt failed, both counts SHALL be reduced by one on the day the scan was taken, never below zero. A scan that got a usable or a "not a receipt" answer, or that was cancelled by the user, SHALL stay counted.

#### Scenario: Fallback
- **WHEN** two models fail and the third reads the receipt
- **THEN** the counts rise by exactly 1

#### Scenario: All failed
- **WHEN** every attempt fails
- **THEN** the counts are as before the scan

#### Scenario: Failure after midnight
- **WHEN** a scan is taken at 23:59:50 and fails at 00:00:10
- **THEN** the count of the earlier day is reduced and the new day is unchanged

### Requirement: Remaining quota is visible in the sheet
`GET /api/scan/quota` SHALL return `{used, cap, user_used, user_cap, resets_at}` for the signed-in user. The sheet SHALL show the shared remainder as "Sisa 23/25 hari ini" and the user's own remainder, before a photo is chosen. When either is zero, the photo buttons SHALL be disabled with an explanation and "Isi manual" SHALL stay available.

#### Scenario: Count goes down
- **WHEN** 2 of 25 are used, the user opens the sheet, and then scans one receipt
- **THEN** the sheet shows "Sisa 23/25 hari ini" before and "Sisa 22/25 hari ini" when opened again

#### Scenario: Used up
- **WHEN** the user has used 3 of 3
- **THEN** "Ambil foto" and "Pilih foto" are disabled, the text says that it is available again tomorrow, and "Isi manual" works

#### Scenario: Quota cannot be read
- **WHEN** the quota request fails
- **THEN** the sheet says so with "Coba lagi" and "Isi manual", and the photo buttons are disabled

### Requirement: Counters hold no content and are isolated
The counters SHALL hold only a day, a number, and for the per-user counter the user id. A user SHALL be able to read only their own count and SHALL NOT be able to change any count except through a scan. Counters older than 7 days SHALL be removed. Deleting the account SHALL remove the user's counters; "Hapus semua data" SHALL keep them, so that it cannot be used to reset the limit.

#### Scenario: Isolation
- **WHEN** user B reads the quota after user A used 3 scans
- **THEN** B's `user_used` is 0 and only the shared `used` includes A's scans

#### Scenario: Direct change
- **WHEN** the application role tries to insert, update, or delete a counter row directly
- **THEN** the database refuses it

#### Scenario: Clean-up
- **WHEN** a scan is taken and counters from 8 days ago exist
- **THEN** those are gone afterwards, for every user

#### Scenario: Delete all data
- **WHEN** a user who used 3 scans confirms "Hapus semua data"
- **THEN** `user_used` is still 3 that day
