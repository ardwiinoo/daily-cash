# Spec Delta

## MODIFIED Requirements

### Requirement: Motion respects user preference
Transitions SHALL last 150–250 ms and SHALL be disabled or reduced under `prefers-reduced-motion: reduce`. Movement SHALL use only `transform` and `opacity`. Durations, easing, stagger, and slide distance SHALL be tokens. Loading placeholders MAY loop a slow change of `opacity` for as long as they are shown.

#### Scenario: Reduced motion
- **WHEN** the browser reports `prefers-reduced-motion: reduce` and a Sheet opens
- **THEN** the Sheet appears without a slide animation

#### Scenario: Placeholder loop stops
- **WHEN** the browser reports `prefers-reduced-motion: reduce` and a skeleton is shown
- **THEN** the skeleton does not animate

#### Scenario: Literal duration outside tokens
- **WHEN** the `tokens` scanner reads a component CSS file containing `animation: enter 200ms`
- **THEN** the scanner exits non-zero and names the file and line number
