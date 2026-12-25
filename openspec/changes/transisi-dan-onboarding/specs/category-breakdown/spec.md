# Spec Delta

## Purpose

Defines how Ringkasan lays out the month's expenses per category, so that every name, amount, and share can be read at a glance on a phone.

## ADDED Requirements

### Requirement: The breakdown reads as a list
"Pengeluaran per kategori" SHALL show the ring with the month's total expenses inside it, and below it one row per category with a color swatch, the name, the amount, and the share. Amounts and shares SHALL each be aligned to the right in their own column. Text SHALL NOT overlap or be cut off.

#### Scenario: Narrow phone
- **WHEN** the screen is 320 px wide and a category named "Kebutuhan rumah tgg" has Rp 12.500.000
- **THEN** the name takes at most 2 lines, no texts overlap, and the page does not scroll sideways

#### Scenario: Aligned columns
- **WHEN** three categories have amounts of different lengths
- **THEN** their amounts end at the same horizontal position, and so do their shares

#### Scenario: Total in the ring
- **WHEN** the month's expenses are Rp 464.000
- **THEN** "Total keluar" and "Rp 464.000" are shown inside the ring
