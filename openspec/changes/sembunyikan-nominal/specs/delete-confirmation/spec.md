# Spec Delta

## Purpose

Makes sure that nothing is deleted by a slip of the finger.

## ADDED Requirements

### Requirement: Every delete asks first

Deleting an entry, a subscription, or a payment recorded for a subscription SHALL first show a question with "Hapus" and "Tidak jadi". Nothing SHALL be removed until "Hapus" in the question is tapped. Closing the question in any way SHALL keep everything. "Urungkan" in the message after saving an entry SHALL NOT ask, because it is itself a correction. Deleting all data and deleting the account SHALL keep their own stricter questions.

#### Scenario: Delete an entry

- **WHEN** "Hapus" is tapped in the sheet of an entry and then "Tidak jadi"
- **THEN** the entry is unchanged and nothing was sent

#### Scenario: Confirmed

- **WHEN** "Hapus" is tapped in the question
- **THEN** the entry is gone and "Urungkan" is offered

#### Scenario: Recorded payment

- **WHEN** "Batalkan" is tapped on a paid bill
- **THEN** the question says that its expense will be deleted, and the bill stays paid until this is confirmed

### Requirement: The question names what is deleted

The question SHALL name the entry by category, date, and amount, or the subscription by its name, and say what stays. While amounts are hidden it SHALL NOT show the amount. The focus SHALL start on "Tidak jadi", and the question SHALL be announced by a screen reader and pass axe.

#### Scenario: Subscription

- **WHEN** "Hapus" is tapped for "Netflix"
- **THEN** the question reads "Hapus Netflix?" and says that recorded payments stay in Riwayat

#### Scenario: Pressed twice

- **WHEN** Enter is pressed twice quickly on "Hapus" in the sheet of an entry
- **THEN** the entry is not deleted
