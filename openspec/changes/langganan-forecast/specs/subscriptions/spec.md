## ADDED Requirements

### Requirement: Subscription data shape
The system SHALL keep each subscription in `vault.subs` as `{ id, name, amt, cycle, day, month?, start, until?, cat }`: `id` is 8 lowercase base36 characters generated on the device; `name` is 1 to 30 characters; `amt` is a whole-rupiah integer from 1 to 9.999.999.999; `cycle` is `monthly` or `yearly`; `day` is 1 to 31; `month` (1 to 12) is required for `yearly` and absent for `monthly`; `start` and `until` are real calendar dates `YYYY-MM-DD`; `cat` is a category id. A skip key SHALL be the string `id:period` with value `true` in `vault.skips`. Unknown fields SHALL be preserved.

#### Scenario: Category archived or missing
- **WHEN** a charge is marked paid and the subscription's `cat` is archived or no longer exists
- **THEN** the record uses the first active expense category, and the subscription keeps its stored `cat` untouched

#### Scenario: Shape validation
- **WHEN** a subscription has a yearly cycle without `month`, a `day` of 0 or 32, or a non-integer amount
- **THEN** it is dropped when the vault is read, without throwing

### Requirement: Subscriptions do not deduct from the balance automatically
The system SHALL treat subscription charges as forecasts. The system SHALL NOT create an expense record, or change the balance, summary, donut, or a budget target's "spent" figure, merely because a due date has arrived or passed.

#### Scenario: Due date passes without a mark
- **WHEN** the subscription "Netflix" at Rp 186.000 with due day 5 has passed in the current month and has no mark
- **THEN** the balance, this month's total expenses, and the target's "spent" figure do not change
- **AND** the charge appears in the "Terlambat" (overdue) group as a forecast

#### Scenario: New subscription whose start date is today
- **WHEN** the user adds a subscription with due day 5 and start date 2026-12-12
- **THEN** there is no December charge (the due date is before the start date) and no expense record is created

#### Scenario: New subscription whose start date is early in the month
- **WHEN** the user adds a subscription with due day 5 and start date 2026-12-01 on 2026-12-12
- **THEN** the December charge appears as overdue and no expense record is created

### Requirement: Charge status is derived from real data
The system SHALL determine the status of every charge (subscription, period `YYYY-MM`) from data, without a separate status column: `paid` when a record exists with id `subEntryId(subId, period)`; `skipped` when the key `subId:period` exists in `vault.skips`; otherwise `pending` when the due date has not passed, or `overdue` when it has.

#### Scenario: Pending status
- **WHEN** today is 2026-12-12 and a subscription with due day 20 has no mark
- **THEN** the December charge is `pending`

#### Scenario: Paid wins over skipped
- **WHEN** a charge has both a paid record and a skip key because of data from two devices
- **THEN** its status is `paid`

#### Scenario: 60-day overdue window
- **WHEN** today is 2026-12-12 and a charge due 2026-09-05 was never marked
- **THEN** the charge is not shown on the Subscriptions page and is not counted in any figure

### Requirement: Marking a charge paid creates a real expense record
Until the summary screen exists (`ringkasan-target`), "counts in the balance, summary, donut, and target" is verified through History (day and month totals) and through the pure functions that those screens will call; the rule itself is unchanged. When the user marks a `pending` or `overdue` charge as paid, the system SHALL create one expense record with id `subEntryId(subId, period)`, the amount confirmed by the user (default: the subscription amount), the date chosen by the user (default: today), the subscription's category, a note containing the subscription name, and the reference `sub: { id, period }`. That record SHALL count in the balance, summary, donut, and the target's "spent" figure in the month of the record's date.

#### Scenario: Mark paid with default values
- **WHEN** the user taps "Sudah dibayar" on the December Netflix charge (Rp 186.000) and saves without changing any field on 2026-12-12
- **THEN** one expense record of Rp 186.000 dated 2026-12-12 is created
- **AND** the December balance decreases by Rp 186.000
- **AND** the charge moves to the "Dibayar" (paid) group

#### Scenario: Amount differs from the subscription
- **WHEN** the user changes the amount to Rp 195.000 in the mark-paid sheet and saves
- **THEN** the record is created with Rp 195.000
- **AND** the subscription amount stays Rp 186.000

#### Scenario: Paid in the following month
- **WHEN** the user marks the 2026-12 charge paid with date 2027-01-02
- **THEN** the record counts in January 2027 expenses
- **AND** the December-period charge is `paid` and no longer appears as overdue

#### Scenario: Two devices mark at the same time
- **WHEN** two devices mark the same charge paid before syncing
- **THEN** the server stores exactly one record for that id
- **AND** the balance decreases only once

#### Scenario: Marked while offline
- **WHEN** the user marks a charge paid with no network
- **THEN** the record enters the offline queue and the charge immediately shows as paid
- **AND** when back online the record is sent without duplication

### Requirement: Subscription record identifiers are deterministic
The system SHALL derive `subEntryId(subId, period)` as the first 16 bytes of `SHA-256("kas/sub/v1|" + subId + "|" + period)` with the version bits set to 8 and the variant bits set to RFC 4122, written as a UUID. The function SHALL return the same value for the same input and different values for different periods.

#### Scenario: Deterministic
- **WHEN** `subEntryId("sub-netflix", "2026-12")` is computed twice
- **THEN** the results are identical and form a valid version-8 UUID

#### Scenario: Different period
- **WHEN** `subEntryId("sub-netflix", "2026-12")` is compared with `subEntryId("sub-netflix", "2027-01")`
- **THEN** the results differ

### Requirement: Skip and undo
The system SHALL let the user skip a single charge month without creating a record, and undo either a paid or a skipped mark so the charge returns to `pending` or `overdue`. Undoing a paid mark SHALL delete the associated record. Deleting a subscription record from History SHALL have the same effect as undoing the paid mark.

#### Scenario: Skip this month
- **WHEN** the user taps "Lewati bulan ini" on the December Spotify charge
- **THEN** no record is created and the balance does not change
- **AND** the charge appears in the "Dilewati" (skipped) group and is excluded from the December forecast

#### Scenario: Undo paid
- **WHEN** the user taps "Batalkan" on a paid charge
- **THEN** the associated record is deleted (with an Undo option) and the balance rises by its amount
- **AND** the charge returns to `pending` or `overdue`

#### Scenario: Delete from History
- **WHEN** the user deletes the record created by mark-paid from History
- **THEN** the related charge returns to `pending` or `overdue`

#### Scenario: Undo skipped
- **WHEN** the user taps "Batalkan" on a skipped charge
- **THEN** the skip key is removed from the vault and the charge returns to `pending` or `overdue`

### Requirement: Charge dates and cycles
The system SHALL compute monthly charge dates on `day` of every month from the start date, clamping days 29 to 31 to the last day of that month; yearly charges SHALL fall only in the specified `month`. Charges before the start date and after `until` (when ended) SHALL NOT exist.

#### Scenario: End-of-month clamping
- **WHEN** a subscription with due day 31 is computed for February 2027
- **THEN** its charge date is 2027-02-28

#### Scenario: Leap year
- **WHEN** a yearly subscription due on 29 February is computed for February 2028 and February 2027
- **THEN** the charge dates are 2028-02-29 and 2027-02-28

#### Scenario: Yearly subscription in another month
- **WHEN** a yearly subscription due in March is computed for December
- **THEN** there is no charge that month

#### Scenario: Ended subscription
- **WHEN** a subscription is ended with `until` 2026-10-15
- **THEN** charges after 2026-10-15 do not exist
- **AND** previously paid records remain

### Requirement: Current-month charge list
The system SHALL show the current month's charges in the groups Overdue, Pending, Paid, and Skipped, each with its count and total amount, and SHALL distinguish the groups with text labels in addition to color.

#### Scenario: Group summary
- **WHEN** this month has Netflix Rp 186.000 paid, Spotify Rp 55.000 skipped, and two pending charges of Rp 59.000 and Rp 40.000
- **THEN** the paid total is Rp 186.000, the skipped total is Rp 55.000, and the pending total is Rp 99.000
- **AND** the pending total is not counted as spending

#### Scenario: Empty state
- **WHEN** the user has no subscriptions
- **THEN** the page shows a prompt to add one and explains that a charge only deducts from the balance after it is marked paid

### Requirement: 12-month forecast
The system SHALL show the forecast total for each of 12 months starting with the current month: the sum of charges of active subscriptions in that month, excluding skipped ones; yearly charges SHALL be counted at full amount in their due month.

#### Scenario: Yearly only in its month
- **WHEN** there is a monthly subscription of Rp 100.000 and a yearly one of Rp 1.200.000 due in March
- **THEN** the March forecast is Rp 1.300.000 and every other month is Rp 100.000

### Requirement: Figures for the budget target
The system SHALL provide a pure domain function that, given the subscriptions, the month's entries, the skip keys, and today's date, returns `S` (the sum of `paid` charges for that month's period) and `M` (the sum of `pending` and `overdue` charges, excluding `skipped`), without reading a global clock.

#### Scenario: S and M
- **WHEN** this month has a paid charge of Rp 186.000 and pending charges of Rp 59.000 and Rp 40.000
- **THEN** `S` = 186.000 and `M` = 99.000

### Requirement: Subscriptions tab badge
The system SHALL show a numeric badge on the Subscriptions tab equal to the number of `overdue` charges plus `pending` charges due within the next 3 days, and SHALL hide it when zero.

#### Scenario: Badge
- **WHEN** there is one overdue charge and one pending charge due tomorrow
- **THEN** the badge shows 2

#### Scenario: All clear
- **WHEN** there are no overdue charges and none due within 3 days
- **THEN** no badge is shown

### Requirement: Subscriptions are encrypted and bounded
The system SHALL store subscriptions and skip keys only inside the encrypted `vault.blob`, limit them to 60 subscriptions with names up to 30 characters, drop skip keys older than 13 months, and sanitize invalid data when the vault is read without throwing. The server SHALL NOT accept or store subscription data in readable form.

#### Scenario: Count limit
- **WHEN** the user tries to add a 61st subscription
- **THEN** the addition is rejected with a clear message

#### Scenario: Corrupt data
- **WHEN** the vault contains a subscription with a negative amount and one valid subscription
- **THEN** the invalid one is dropped and the valid one remains

#### Scenario: No readable text in the database
- **WHEN** a full flow (add subscription, mark paid) is run with the name "Netflix Uji"
- **THEN** searching all database tables for "Netflix Uji" and for its amount finds nothing
