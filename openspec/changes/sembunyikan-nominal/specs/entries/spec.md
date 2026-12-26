# Spec Delta

## ADDED Requirements

### Requirement: The chosen date is visible on Catat

After another date was chosen, the third date chip SHALL show it in short form with a calendar icon, be marked as selected, and be named with the full date for assistive technology. The year SHALL be added only when it is not the current one. The three chips SHALL stay on one line from 360 px. Tapping the chip again SHALL open the calendar on the chosen date. After saving, the form SHALL return to "Hari ini".

#### Scenario: Another day

- **WHEN** Saturday 5 December 2026 is chosen at 360x740
- **THEN** the chip shows "Sab, 5 Des", is selected, all chips are on one line, and every number key is above "Simpan"

#### Scenario: Another year

- **WHEN** 30 December 2025 is chosen in 2026
- **THEN** the chip shows "30 Des 2025"

#### Scenario: Change it again

- **WHEN** the chip with "Sab, 5 Des" is tapped
- **THEN** the calendar opens with 5 December selected
