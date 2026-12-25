# Spec Delta

## ADDED Requirements

### Requirement: One main color on neutral surfaces
Buttons, links, focus, the current destination, and selected choices without an own color SHALL use the main color token. Surfaces, amounts, and number keys SHALL be neutral. The lavender tokens SHALL be used only for a category that has this color. Income and expense amounts SHALL use the green and red text tokens.

#### Scenario: No purple left in the frame
- **WHEN** the source is scanned
- **THEN** the lavender tokens appear only in the token file, the palette mapping for categories, and the component gallery

### Requirement: Controls answer at once
Every button SHALL show a pressed state. A button whose action takes longer than 300 ms SHALL show that it is working, keep its width, and ignore further taps. The result SHALL be shown by the changed screen or a toast.

#### Scenario: Slow save
- **WHEN** saving a category takes 2 seconds and the button is tapped three times
- **THEN** one write is sent, the button shows and announces that it is working, and its width does not change

### Requirement: Errors stand next to their field
A form error that belongs to a field SHALL be shown at that field, be linked to it for assistive technology, and move the focus to the first wrong field. It SHALL disappear when the field is corrected.

#### Scenario: Missing amount
- **WHEN** "Simpan" is tapped in "Tambah langganan" with a name but no amount
- **THEN** the message is at the amount field, the field has the focus, and the name is still filled in

## MODIFIED Requirements

### Requirement: Pastel palette with verified contrast
The system SHALL provide tokens mint, mawar, lavender, mentega, langit, persik, sage, and muda (fill and text/line) matching the product palette, on background `#FBF8F3`, primary text `#2B2520`, secondary text `#6F675B`, and primary button `#2D5F86` with white text. Every text/fill pair SHALL reach a contrast ratio ≥ 4.5:1 and graphical lines ≥ 3:1.

#### Scenario: Contrast script
- **WHEN** the contrast script runs over all token pairs
- **THEN** every text pair is ≥ 4.5:1 and the script exits 0

#### Scenario: Failing pair
- **WHEN** a text token is changed so its ratio against its background is 4.4:1
- **THEN** the contrast script exits non-zero and names that pair

### Requirement: Accessible base components
The system SHALL provide Button, Chip, Sheet, Toast, Field, and a navigation with five destinations (Catat, Ringkasan, Riwayat, Langganan, Profil) that is a bottom tab bar on phones and a side rail from 768 px. Interactive touch targets SHALL be ≥ 44 px. Chips and charts SHALL have a 1.5 px border in the text color. Components SHALL have no axe WCAG A/AA violations in any state.

#### Scenario: Axe in all states
- **WHEN** the component gallery page is checked with axe in normal, focus, disabled, working, error, and Sheet-open states
- **THEN** there are no WCAG A/AA violations

#### Scenario: Sheet keyboard navigation
- **WHEN** a Sheet is opened and the user presses Tab repeatedly, then Esc
- **THEN** focus stays trapped in the Sheet, and Esc closes it and returns focus to the trigger

#### Scenario: Five tabs
- **WHEN** the navigation renders
- **THEN** five destinations appear in order with a text label and an icon, and the active one is marked `aria-current="page"`
