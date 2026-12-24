## Purpose

The standing, testable quality bar for Kas Harian: it can be installed, it is usable by everyone including with assistive technology, it stays fast on a mid-range phone, it never stores pages or data in a browser cache, and its edges speak gently.

## ADDED Requirements

### Requirement: The app is installable
The system SHALL serve a web manifest with an Indonesian name and short name, `lang` `id`, `start_url` and `scope` `/`, `display` `standalone`, and background and theme colors equal to the design tokens, plus PNG icons of 192 and 512 pixels and a maskable 512 icon. It SHALL also provide an Apple touch icon and a theme color in the page head. Installability SHALL NOT depend on a Service Worker.

#### Scenario: Manifest
- **WHEN** the manifest is requested
- **THEN** it is valid JSON with the fields above, and each icon it lists exists and has the declared size

#### Scenario: Brand colors
- **WHEN** the manifest colors are compared with the design tokens
- **THEN** they are identical

#### Scenario: Head tags
- **WHEN** any page is loaded
- **THEN** it links the manifest, declares a theme color, and links the Apple touch icon

### Requirement: Nothing is cached by the browser on our behalf
The system SHALL NOT store pages, RSC payloads, `/api/*` responses, or any user data in Cache Storage, and SHALL NOT register a Service Worker with a fetch handler. The only Service Worker is the push worker, registered on demand.

#### Scenario: No cache after use
- **WHEN** a user signs in, records an entry, opens every screen, and signs out
- **THEN** Cache Storage holds no entries and no Service Worker is registered unless the user enabled reminders

#### Scenario: No fetch handler
- **WHEN** the shipped worker file is inspected
- **THEN** it registers no `fetch` listener and does not use the Cache API

### Requirement: Errors speak gently
The system SHALL show Indonesian, non-judgmental pages for an unknown address, an unexpected error, and a failure of the root layout. Each SHALL offer a clear way back (to Catat, or to retry) and SHALL NOT show stack traces, error messages, or identifiers.

#### Scenario: Unknown address
- **WHEN** the user opens an address that does not exist
- **THEN** a gentle Indonesian page with a link to Catat appears and the response status is 404

#### Scenario: Unexpected error
- **WHEN** a screen throws while rendering
- **THEN** a gentle Indonesian page offers "Coba lagi" and a way home, without technical text

### Requirement: Offline limits are stated in the UI
While the device is offline, choosing another screen SHALL be answered with a short explanation that moving between screens needs a connection and that recording still works on the open screen, and SHALL NOT leave the open screen.

#### Scenario: Offline tab change
- **WHEN** the device is offline and the user taps another tab
- **THEN** a toast explains the limit in plain words and the current screen stays open

#### Scenario: Back online
- **WHEN** the connection returns
- **THEN** tapping a tab navigates normally

### Requirement: Every screen has its own title
The system SHALL give each route a distinct title in the form "<Screen> · Kas Harian" (Catat is "Catat · Kas Harian"), so assistive technology and the task switcher can tell screens apart.

#### Scenario: Titles
- **WHEN** each route is opened
- **THEN** its document title is distinct and ends with "Kas Harian"

### Requirement: Accessibility is a standing gate
The system SHALL pass axe at WCAG 2.0/2.1 A and AA with no violations on every screen and in each key state (empty, with data, each sheet, error, offline notice). Interactive controls SHALL have a touch target of at least 44 by 44 CSS pixels (inline text links inside a sentence excepted), text inputs SHALL use at least 16 px, the page SHALL allow zoom, and motion SHALL be removed when the user prefers reduced motion.

#### Scenario: Axe sweep
- **WHEN** the sweep visits every screen and state
- **THEN** axe reports no violations

#### Scenario: Touch targets
- **WHEN** every visible button, link, and field on each screen is measured
- **THEN** each is at least 44 by 44 CSS pixels

#### Scenario: Input size and zoom
- **WHEN** text inputs and the viewport meta are inspected
- **THEN** inputs compute to at least 16 px and the viewport does not disable zoom

#### Scenario: Reduced motion
- **WHEN** the user prefers reduced motion and opens a sheet or a toast
- **THEN** no animation or transition runs

#### Scenario: Keyboard
- **WHEN** a user operates the record flow with the keyboard only
- **THEN** every control is reachable in a sensible order and the focused control is visibly outlined

### Requirement: Performance is a standing gate
The system SHALL keep the production build within CLS 0.1 and LCP 2.5 s on the main routes under a mid-range phone profile (CPU slowed 4x, slow 4G), and the initial JavaScript of every route SHALL stay within 150 KiB gzip.

#### Scenario: Layout stability
- **WHEN** each main route loads under the phone profile
- **THEN** cumulative layout shift is at most 0.1

#### Scenario: Largest paint
- **WHEN** each main route loads under the phone profile
- **THEN** largest contentful paint is at most 2.5 s

#### Scenario: JavaScript budget
- **WHEN** the budget check runs after a build
- **THEN** every route is at or under 150 KiB gzip
