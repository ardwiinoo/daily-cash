# Spec Delta

## ADDED Requirements

### Requirement: Screens share one rhythm
All signed-in screens SHALL use the same title size, page margin, distance between sections, and distance inside sections, and the distance between sections SHALL be larger than the one inside them. Amounts SHALL NOT break across lines. Rows of one list SHALL share one card with dividers.

#### Scenario: Same title
- **WHEN** Catat, Riwayat, Ringkasan, Langganan, and Profil are opened at 390 px
- **THEN** their titles have the same font size and the same distance from the top and left edge

#### Scenario: Amounts stay whole
- **WHEN** the month has income and expenses of Rp 12.500.000 and the screen is 320 px wide
- **THEN** every amount in the summary cards is on one line and the page does not scroll sideways

### Requirement: Selected choices stand out
A selected chip SHALL differ from an unselected one by swapped text and background color, and SHALL report its state to assistive technology. Both states SHALL have text contrast of at least 4.5:1.

#### Scenario: Contrast of both states
- **WHEN** the contrast script runs
- **THEN** it checks every chip tone in both states and exits 0

## MODIFIED Requirements

### Requirement: Motion respects user preference
Transitions SHALL last 150–250 ms and SHALL be disabled or reduced under `prefers-reduced-motion: reduce`. Movement SHALL use only `transform` and `opacity`. Durations, easing, stagger, and slide distance SHALL be tokens. Loading placeholders MAY loop a slow change of `opacity` for as long as they are shown. Charts MAY take 400–700 ms in total and MAY also animate the drawing of a line.

#### Scenario: Reduced motion
- **WHEN** the browser reports `prefers-reduced-motion: reduce` and a Sheet opens
- **THEN** the Sheet appears without a slide animation

#### Scenario: Placeholder loop stops
- **WHEN** the browser reports `prefers-reduced-motion: reduce` and a skeleton is shown
- **THEN** the skeleton does not animate

#### Scenario: Literal duration outside tokens
- **WHEN** the `tokens` scanner reads a component CSS file containing `animation: enter 200ms`
- **THEN** the scanner exits non-zero and names the file and line number

#### Scenario: Chart duration
- **WHEN** a chart with 31 bars is drawn, including the delay between its bars
- **THEN** its last movement ends between 400 and 700 ms after its first
