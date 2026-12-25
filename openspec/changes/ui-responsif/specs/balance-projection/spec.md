# Spec Delta

## Purpose

Defines the estimated balance line in Langganan. It shows what subscriptions do to the money over the coming months. It is a simulation: it never becomes part of the real balance.

## ADDED Requirements

### Requirement: Subscriptions are shown as a balance line
Langganan SHALL show a chart with the real balance of the past three months up to today as a solid line, and from today on a dashed line that steps down on each future charge of the active subscriptions, for 6 or 12 months. Skipped and paid charges SHALL NOT be counted again. Unpaid charges SHALL be counted on their due date, or today when that date has passed. If the balance becomes negative, a zero line SHALL be shown.

#### Scenario: Steps on the due dates
- **WHEN** the balance is Rp 1.000.000 on 25 December and a subscription costs Rp 100.000 on the 5th of each month, with December paid
- **THEN** the estimate is Rp 900.000 on 5 January and Rp 400.000 at the end of June

#### Scenario: Yearly subscription
- **WHEN** a yearly subscription of Rp 1.200.000 is due in March
- **THEN** the line has one step of Rp 1.200.000 in March

#### Scenario: Skipped month
- **WHEN** January was skipped for a subscription
- **THEN** the line has no step for it in January

#### Scenario: Overdue charge
- **WHEN** a charge of Rp 50.000 is overdue and not marked
- **THEN** the dashed line starts Rp 50.000 below the balance of today, and the balance itself is unchanged

### Requirement: The estimate is honest
The chart SHALL be labeled "Perkiraan" and say that it counts subscriptions only, without income or other spending. The estimate SHALL NOT enter the balance, the summary, or a target.

#### Scenario: Real figures unchanged
- **WHEN** the chart is shown and a subscription is added but not paid
- **THEN** the balance and expenses in Ringkasan are the same as before

#### Scenario: Balance unknown
- **WHEN** not all entries could be loaded, or the device is offline
- **THEN** no line is drawn, a gentle message with "Coba lagi" is shown, and the 12-month list stays available

### Requirement: The effect is visible before saving
While adding or changing a subscription with a valid amount and date, the sheet SHALL show its cost per year and the estimated balance after 12 months without and with it, as text and as two lines that differ by pattern. Nothing SHALL be saved or sent by this preview.

#### Scenario: New monthly subscription
- **WHEN** Rp 65.000 per month is entered in "Tambah langganan"
- **THEN** "Setahun jadi Rp 780.000" is shown and the second line lies below the first

#### Scenario: Incomplete form
- **WHEN** the amount is empty
- **THEN** no preview is shown and no error appears because of it

### Requirement: The projection can be read by everyone
Values SHALL be readable by touch, pointer, and keyboard in a fixed line above the chart, as in Ringkasan. The 12-month list SHALL remain as the text alternative. Solid and dashed SHALL distinguish real from estimated, not color alone. The chart code SHALL load only when it is about to be seen.

#### Scenario: Read a date
- **WHEN** a place after today is tapped
- **THEN** the line above shows the date, "perkiraan", and the amount

#### Scenario: Axe
- **WHEN** axe runs on Langganan with the chart and on the subscription sheet with the preview
- **THEN** there are no WCAG A or AA violations
