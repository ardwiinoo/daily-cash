# Spec Delta

## Purpose

Defines the frame around every signed-in screen: what a person sees before the content is ready, how content replaces it, and how one screen gives way to the next.

## ADDED Requirements

### Requirement: The frame is visible at once
The first response for every signed-in screen SHALL already contain the tab bar, the screen's title or its placeholder, and a skeleton of the screen's content. No screen SHALL show a visible text saying that it is loading or being prepared.

#### Scenario: Frame arrives without scripts
- **WHEN** a signed-in person opens `/`, `/ringkasan`, `/riwayat`, `/langganan`, or `/profil` and scripts have not run yet
- **THEN** the five tabs and the skeleton of that screen are visible

#### Scenario: No preparing text
- **WHEN** any signed-in screen loads with the vault request delayed by 3 seconds
- **THEN** a skeleton is visible during the delay, the words "menyiapkan" and "Memuat" are not visible, and the real content then replaces the skeleton

### Requirement: Skeletons hold the place of the content
A skeleton SHALL have the same arrangement and sizes as the content it stands for. Replacing it SHALL keep cumulative layout shift at or below 0.1 per screen, both for an account without entries and for one with entries.

#### Scenario: Stable layout with data
- **WHEN** each of the five screens is loaded for an account with 30 entries and one subscription, under a CPU slowed 4 times and slow 4G
- **THEN** cumulative layout shift on each screen is at most 0.1

#### Scenario: Reload keeps things in place
- **WHEN** the person reloads a screen
- **THEN** the title and the tab bar have the same position, within 1 CSS pixel, in the skeleton and in the loaded screen, and the first painted frame has the app's background color

#### Scenario: Data arrives after the screen
- **WHEN** Riwayat, Ringkasan, or Langganan is open and its data request takes 2 seconds
- **THEN** placeholders stand where the data will appear, and no "empty" message is shown before the data is known

### Requirement: Skeletons always end
A skeleton SHALL be replaced by content or by an error with the button "Coba lagi" within 20 seconds. A request for screen data SHALL be given up after 10 seconds without an answer.

#### Scenario: Data never answers
- **WHEN** Riwayat is open and its data request gets no answer
- **THEN** within 20 seconds the skeleton is gone and an error with "Coba lagi" is shown

#### Scenario: Retry
- **WHEN** the server answers again and the person taps that "Coba lagi"
- **THEN** the entries appear without a page reload

### Requirement: Content enters softly
Content that replaces a skeleton SHALL enter with a fade and a short upward slide of 150 to 250 ms, using only opacity and transform. Items MAY enter one after another with at most 40 ms between them, for at most the first 6 items. Content SHALL be usable from its first frame.

#### Scenario: Only cheap properties
- **WHEN** a screen's content enters
- **THEN** every running animation changes only `opacity` or `transform` and lasts between 150 and 250 ms

#### Scenario: Long list
- **WHEN** a list with 30 entries enters
- **THEN** items 1 to 6 start at most 40 ms apart and the remaining items start no later than the sixth

#### Scenario: Data changes later
- **WHEN** the person saves, edits, or deletes an entry on a screen that is already open
- **THEN** the screen does not play its entrance again

### Requirement: Changing screens responds at once
While online, tapping a tab SHALL show the chosen screen's skeleton or content without waiting for the server. The tab bar SHALL stay in place, and taps made during a transition SHALL work.

#### Scenario: Slow server
- **WHEN** the app has been open for a few seconds, the server then takes 2 seconds to answer, and the person taps "Riwayat"
- **THEN** within 300 ms the Riwayat title is visible and its tab is marked as current

#### Scenario: Each tab shows its own skeleton
- **WHEN** the person goes from any tab to any other tab with a slow server
- **THEN** the skeleton of the chosen screen appears, never that of a different screen

#### Scenario: Quick taps
- **WHEN** the person taps "Ringkasan" and, within 100 ms, "Riwayat"
- **THEN** Riwayat opens

#### Scenario: From sign-in into the app
- **WHEN** sign-in succeeds
- **THEN** the frame with the Catat skeleton appears, then the Catat form, without a blank screen in between

### Requirement: Loading is announced, not drawn
A region that shows a skeleton SHALL be marked busy for assistive technology and SHALL contain one visually hidden status text. Placeholder shapes SHALL be hidden from assistive technology and SHALL NOT be focusable.

#### Scenario: Screen reader
- **WHEN** a skeleton is on screen
- **THEN** the region has `aria-busy="true"`, its only announced text is "Sedang memuat", and pressing Tab reaches only the tab bar links

#### Scenario: Axe on skeletons
- **WHEN** axe runs on each of the five screens while its skeleton is shown
- **THEN** there are no WCAG A/AA violations

### Requirement: No motion when the person prefers less
Under `prefers-reduced-motion: reduce`, skeletons SHALL stand still, and content, screens, and the guide SHALL appear in their final state without animation.

#### Scenario: Reduced motion
- **WHEN** reduced motion is preferred and the person opens the app, changes tabs, and opens the guide
- **THEN** no animation or transition is running at any of these moments
