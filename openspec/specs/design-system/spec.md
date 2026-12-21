# design-system Specification

## Purpose

Defines the Kas Harian design system: a single set of tokens for color, size, and font, accessible base components, and automatic enforcement so the look stays consistent and gentle.

## Requirements

### Requirement: All styling goes through tokens
All colors, sizes, and `font-size` values SHALL be defined as variables in `src/styles/tokens.css`. Other source files SHALL NOT contain hex values, pixel numbers, or literal `font-size`, except lines marked with a `token-ok` comment.

#### Scenario: Hex outside tokens
- **WHEN** the `tokens` scanner reads a component CSS file containing `color: #fff`
- **THEN** the scanner exits non-zero and names the file and line number

#### Scenario: Marked exception
- **WHEN** the same line carries a `token-ok` comment
- **THEN** the scanner does not report that line

#### Scenario: Token file excluded
- **WHEN** the scanner reads `tokens.css`
- **THEN** hex and pixel values inside it are allowed

### Requirement: Pastel palette with verified contrast
The system SHALL provide tokens mint, mawar, lavender, mentega, langit, persik, sage, and muda (fill and text/line) matching the product palette, on background `#FBF8F3`, primary text `#2B2520`, secondary text `#6F675B`, and primary button `#4C417F` with white text. Every text/fill pair SHALL reach a contrast ratio ≥ 4.5:1 and graphical lines ≥ 3:1.

#### Scenario: Contrast script
- **WHEN** the contrast script runs over all token pairs
- **THEN** every text pair is ≥ 4.5:1 and the script exits 0

#### Scenario: Failing pair
- **WHEN** a text token is changed so its ratio against its background is 4.4:1
- **THEN** the contrast script exits non-zero and names that pair

### Requirement: Typography and spacing
The system SHALL use Inter with tabular figures, no text below 12 px (token equivalent), a spacing scale in multiples of 4 px, and radii of 12, 16, and 999 px. Inputs SHALL be ≥ 16 px and zoom SHALL be allowed.

#### Scenario: Minimum text size
- **WHEN** the font-size tokens are inspected
- **THEN** no text token has a value below 12 px

#### Scenario: Viewport allows zoom
- **WHEN** a page's viewport tag is inspected
- **THEN** it contains neither `user-scalable=no` nor `maximum-scale=1`

### Requirement: Accessible base components
The system SHALL provide Button, Chip, Sheet, Toast, Field, and a bottom tab bar with five tabs (Catat, Ringkasan, Riwayat, Langganan, Profil). Interactive touch targets SHALL be ≥ 44 px. Chips and charts SHALL have a 1.5 px border in the text color. Components SHALL have no axe WCAG A/AA violations in any state.

#### Scenario: Axe in all states
- **WHEN** the component gallery page is checked with axe in normal, focus, disabled, error, and Sheet-open states
- **THEN** there are no WCAG A/AA violations

#### Scenario: Sheet keyboard navigation
- **WHEN** a Sheet is opened and the user presses Tab repeatedly, then Esc
- **THEN** focus stays trapped in the Sheet, and Esc closes it and returns focus to the trigger

#### Scenario: Five tabs
- **WHEN** the bottom tab bar renders
- **THEN** five tabs appear in order with a text label and an icon, and the active tab is marked `aria-current="page"`

### Requirement: Feedback without native dialogs
The system SHALL use Sheet and Toast for confirmation and feedback, and SHALL NOT call `alert`, `confirm`, or `prompt`. UI text SHALL be Indonesian in a gentle tone.

#### Scenario: Native dialog scan
- **WHEN** lint runs on code that calls `window.confirm`
- **THEN** lint fails

#### Scenario: Toast readable by screen readers
- **WHEN** a Toast appears
- **THEN** it is inside a `role="status"` region and disappears on its own without taking focus

### Requirement: Motion respects user preference
Transitions SHALL last 150–250 ms and SHALL be disabled or reduced under `prefers-reduced-motion: reduce`.

#### Scenario: Reduced motion
- **WHEN** the browser reports `prefers-reduced-motion: reduce` and a Sheet opens
- **THEN** the Sheet appears without a slide animation
