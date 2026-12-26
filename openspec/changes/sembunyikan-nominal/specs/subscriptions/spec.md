# Spec Delta

## ADDED Requirements

### Requirement: Paying is easy to find and clearly named

Every bill that is not paid SHALL offer "Tandai sudah dibayar", which records the usual amount for today at once, and "Ubah nominal atau tanggal", which opens the sheet first. Langganan SHALL say that the app only records the payment and does not pay anything.

#### Scenario: Mark at once

- **WHEN** "Tandai sudah dibayar" is tapped on a bill of Rp 186.000
- **THEN** an expense of Rp 186.000 for today exists, the bill moves to the paid group, and "Urungkan" is offered

#### Scenario: Different amount

- **WHEN** "Ubah nominal atau tanggal" is tapped and Rp 190.000 is saved
- **THEN** the expense is Rp 190.000

### Requirement: Ringkasan leads to unpaid bills

For the current month Ringkasan SHALL show the number of overdue and pending bills and their total, with a link "Lihat tagihan" to Langganan. It SHALL say that they are not deducted yet. It SHALL NOT be shown for other months, when nothing is unpaid, or before the data is known. The figures of the month SHALL stay unchanged by it.

#### Scenario: One unpaid bill

- **WHEN** one bill of Rp 186.000 is unpaid this month
- **THEN** Ringkasan shows "1 tagihan belum dibayar" and "Rp 186.000", and the expenses of the month do not contain it

#### Scenario: Everything paid

- **WHEN** the last unpaid bill is marked as paid
- **THEN** the card is gone from Ringkasan

### Requirement: Subscriptions can be deleted

A subscription SHALL be deletable with "Hapus" in its sheet and by swiping its row to the left, as in Riwayat. Deleting SHALL remove it, its unpaid bills, and its part of every forecast. "Akhiri langganan" SHALL remain for subscriptions that simply stopped, and the sheet SHALL explain the difference in one sentence. Deleting SHALL need a connection.

#### Scenario: Room for a new one

- **WHEN** 60 subscriptions exist and one is deleted
- **THEN** a new one can be added

#### Scenario: Offline

- **WHEN** "Hapus" is tapped while offline
- **THEN** nothing is removed and a gentle message asks for a connection

### Requirement: Deleting keeps payments and can be undone

Expenses already recorded for a deleted subscription SHALL stay in Riwayat and in the balance. "Urungkan" SHALL bring back the same subscription with its paid and skipped months.

#### Scenario: Delete keeps the payments

- **WHEN** a subscription of Rp 186.000 with December paid is deleted and this is confirmed
- **THEN** it is gone from the list and the forecast, the expense of Rp 186.000 is still in Riwayat, and the balance is unchanged

#### Scenario: Undo

- **WHEN** it is deleted by mistake and "Urungkan" is tapped
- **THEN** it is back with the same data, December is shown as paid, and a month skipped before is still skipped

### Requirement: Ended subscriptions are out of the way

Subscriptions whose end date has passed SHALL be listed in a closed section "Sudah berakhir" with their number, below the active ones, and SHALL be changeable and deletable there. The section SHALL NOT exist while there are none.

#### Scenario: One ended

- **WHEN** one of three subscriptions ended yesterday
- **THEN** the list shows two, and "Sudah berakhir (1)" can be opened to show the third
