# Spec Delta

## Purpose

Lets a person open the app in public without showing their amounts to people nearby.

## ADDED Requirements

### Requirement: Amounts can be hidden with one tap

Ringkasan, Riwayat, and Langganan SHALL have a button with an eye icon in their header, named "Sembunyikan nominal" or "Tampilkan nominal". While hidden, every amount shown on these screens SHALL be replaced by "Rp •••••" with the same number of dots for every amount, without its sign and without the word "kurang". Switching SHALL NOT load data again or move the page.

#### Scenario: Hide

- **WHEN** Ringkasan shows an expense of Rp 464.000 and the eye is tapped
- **THEN** no digit of an amount is on the screen, and Riwayat and Langganan are hidden too

#### Scenario: Show again

- **WHEN** the eye is tapped a second time
- **THEN** all amounts are back

#### Scenario: Size is not given away

- **WHEN** one entry of Rp 5.000 and one of Rp 12.500.000 are hidden
- **THEN** both read "Rp •••••"

### Requirement: The choice is remembered on this device

The choice SHALL be kept on the device, also after closing the app and after signing out, and SHALL be applied before the first amount is painted. A device without a stored choice SHALL show amounts. The choice SHALL NOT be sent to the server. If the device refuses to store it, the button SHALL still work until the page is closed.

#### Scenario: Opened in public

- **WHEN** amounts were hidden, the app was closed, and it is opened again
- **THEN** amounts are hidden from the first paint on

#### Scenario: Not sent

- **WHEN** amounts are hidden and shown
- **THEN** no request is sent

### Requirement: Charts keep their shape and lose their figures

While hidden, charts SHALL keep their bars, lines, and percentages, but their scale, fixed value line, lists, and accessible texts SHALL NOT contain amounts. The zero line of the balance projection SHALL NOT be shown.

#### Scenario: Read a day

- **WHEN** amounts are hidden and the bar of 5 December is tapped
- **THEN** the line above reads "5 Desember: Rp •••••"

### Requirement: Typing stays visible

The amount being typed on Catat and the amount fields in sheets the person opens SHALL stay visible, because it cannot be checked otherwise.

#### Scenario: Edit while hidden

- **WHEN** amounts are hidden and an entry in Riwayat is opened
- **THEN** its amount can be read and changed in the sheet, and the list behind stays hidden

### Requirement: Hidden also means hidden for a screen reader

While hidden, assistive technology SHALL hear "nominal disembunyikan" instead of the amount, and no accessible name, including the swipe actions, SHALL contain it. The button SHALL be at least 44 by 44 px and work with the keyboard.

#### Scenario: Swipe actions

- **WHEN** amounts are hidden and an entry of Makan with Rp 24.000 is swiped open
- **THEN** no button name contains "24.000"

#### Scenario: Axe

- **WHEN** axe runs on the three screens while hidden
- **THEN** there are no WCAG A or AA violations
