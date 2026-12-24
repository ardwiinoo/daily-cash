## ADDED Requirements

### Requirement: Targets live in the vault
The system SHALL keep an optional monthly target `target` (whole rupiah, 0 or absent means none) and optional per-category targets `catTargets` (category id to whole rupiah) in the encrypted vault, preserving unknown vault fields. Setting or changing targets SHALL require a connection. A target applies to every month (there is no per-month history); past months are shown against the current target and labelled as such.

#### Scenario: Set a monthly target
- **WHEN** the user sets a target of Rp 3.000.000 in the target sheet and saves
- **THEN** the vault holds `target: 3000000` and the progress card appears on Ringkasan

#### Scenario: Remove a target
- **WHEN** the user clears the field and saves
- **THEN** the target is removed and no progress, allowance, or warning is shown for it

#### Scenario: Per-category target
- **WHEN** the user sets Makan to Rp 1.000.000
- **THEN** Makan shows its own progress; categories without a target show none

#### Scenario: Offline
- **WHEN** the device is offline and the user opens the target sheet
- **THEN** saving says that a connection is needed

#### Scenario: Two devices
- **WHEN** two devices change different targets at the same time
- **THEN** both changes survive (the vault edit is re-applied on conflict)

### Requirement: Used amount counts real expenses only
For the current month the system SHALL define `V` as the sum of expenses without a subscription reference, `S` as the sum of expenses with one (paid subscriptions, by record date), and "terpakai" as `V + S`. Pending and overdue subscription charges (`M`) SHALL NOT be part of "terpakai". The per-category used amount SHALL be the sum of that category's expenses (subscription records included).

#### Scenario: Used amount
- **WHEN** variable spending is Rp 600.000 and a paid subscription is Rp 186.000
- **THEN** used is Rp 786.000

#### Scenario: Pending is shown, not spent
- **WHEN** pending subscriptions total Rp 99.000
- **THEN** the target card shows a separate "Langganan menunggu Rp 99.000" row and used is unchanged

### Requirement: Daily allowance reserves pending subscriptions
For the current month the system SHALL show the daily allowance `floor((T − V − S − M) / (D − d + 1))`, never below zero, where `T` is the target, `d` is the day of the month today and `D` the days in the month. It SHALL be computed from an injected "today". It SHALL NOT be shown for past months or when there is no target.

#### Scenario: Worked example
- **WHEN** T = 3.000.000, V = 600.000, S = 186.000, M = 99.000 on 12 December (D = 31)
- **THEN** the daily allowance is 105.750

#### Scenario: Never negative
- **WHEN** V + S + M exceeds T
- **THEN** the allowance is 0, shown with a gentle message, not a negative number

#### Scenario: Last day of the month
- **WHEN** it is the last day of the month
- **THEN** the divisor is 1

### Requirement: Warnings at 80 and 100 percent, once per month
After an entry is saved, the system SHALL compare "terpakai" (monthly) and each category's used amount against its target, and SHALL show one gentle toast the first time the used amount reaches 80% and the first time it reaches 100% of that target in that month. The fact that a warning was shown SHALL be stored in the vault as `alerts` keyed by month, target (`all` or the category id), and level, so another device does not repeat it. Pending subscriptions SHALL NOT trigger warnings. The wording SHALL be soft and non-judgmental.

#### Scenario: Crossing 80 percent
- **WHEN** used goes from Rp 2.300.000 to Rp 2.450.000 against a target of Rp 3.000.000
- **THEN** one toast says the 80% level was reached, and the vault records `2026-12:all:80`

#### Scenario: Not repeated
- **WHEN** another entry is saved afterwards and used is still between 80% and 100%
- **THEN** no toast is shown

#### Scenario: Jumping past both levels
- **WHEN** one entry takes used from 70% to 105%
- **THEN** only the 100% toast is shown, and both levels are recorded

#### Scenario: New month
- **WHEN** a new month starts and used reaches 80% again
- **THEN** the warning is shown again, because the key includes the month

#### Scenario: Editing or deleting
- **WHEN** an entry is edited or deleted
- **THEN** no new warning is raised for the change (warnings follow new saves only)

### Requirement: End-of-month projection
For the current month, from day 5 onward, the system SHALL show a projection `round(V / d × D) + S + M`. It SHALL NOT extrapolate subscriptions. It SHALL NOT be shown for past months, before day 5, or when `V` is zero. When the projection exceeds the target and no 80% or 100% warning was shown on that save, the system SHALL show one gentle note per month, recorded in `alerts` as `YYYY-MM:all:proj`.

#### Scenario: Worked example
- **WHEN** T = 3.000.000, V = 600.000, S = 186.000, M = 99.000 on 12 December
- **THEN** the projection is 1.835.000

#### Scenario: Early in the month
- **WHEN** it is the 3rd
- **THEN** no projection is shown

#### Scenario: Subscriptions are not doubled
- **WHEN** a Rp 186.000 subscription was paid on the 2nd
- **THEN** the projection adds it once through `S`, and V excludes it

#### Scenario: Projection note once
- **WHEN** the projection exceeds the target on a save with no threshold warning
- **THEN** one note is shown and `YYYY-MM:all:proj` is recorded; the next save does not repeat it

### Requirement: Budget figures are pure and testable
The figures `V`, `S`, `M`, used, allowance, projection, and the warnings that a save would raise SHALL be computed by pure functions that receive entries, subscriptions, skips, the target data, the existing `alerts`, and "today" as arguments, with no clock, storage, or network access.

#### Scenario: Deterministic
- **WHEN** the same inputs are given twice with a fake today
- **THEN** the outputs are identical

### Requirement: Target data is encrypted
Targets and `alerts` SHALL exist only inside the encrypted vault. The server SHALL NOT receive them in readable form.

#### Scenario: No readable target in the database
- **WHEN** a target of 3000000 is set and a warning is recorded
- **THEN** no database table contains that number or the alert key in readable form
