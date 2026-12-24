# Proposal

## Why

The product features are done, but F21 (P0) is still open: the app is not yet installable, accessibility and speed are checked screen by screen rather than as one standing gate, and a few edges are rough (English error pages, no word in the UI that moving to another page needs a connection, a manifest and icons that do not exist). This change turns the quality promises of the PRD into things that fail the build when they break.

## What Changes

- **Installable PWA:** a web manifest (Indonesian name, standalone, brand colors taken from the design tokens), PNG icons including a maskable one and an Apple touch icon, and a theme color. Nothing is cached by a Service Worker; installability does not need one.
- **Friendly error pages:** Indonesian, gentle `not-found`, `error`, and `global-error` pages with a way back, never a stack or technical text.
- **Offline wording in the UI:** when the device is offline, tapping another tab says that changing page needs a connection and that recording still works here, instead of dropping into the browser's offline page.
- **Page titles:** each route has its own title (for example "Riwayat · Kas Harian") for screen readers and the task switcher.
- **Standing quality gates in e2e:**
  - an accessibility sweep: axe at WCAG A and AA over every screen and its key states (sheets included), touch targets of at least 44 px, form fields of at least 16 px, zoom not disabled, motion removed under `prefers-reduced-motion`;
  - a performance check on the production build with a mid-range phone profile (CPU slowed, slow 4G): CLS at most 0.1 and LCP at most 2.5 s on the main routes;
  - a guard that nothing is ever stored in Cache Storage and no fetch handler exists.
- Whatever these gates find is fixed in this change.

## Capabilities

### New Capabilities
- `quality`: installability, error pages, offline wording, titles, and the standing accessibility, performance, and cache gates.

### Modified Capabilities
(none. Existing specs keep their requirements; the budget gate for initial JavaScript already exists in `platform`.)

## Out of scope

- Offline reopening of the app or caching of pages, RSC payloads, or `/api/*` (decision: offline works on the open screen only; the PRD accepts this).
- An in-app "install" button or prompt (the browser's own install entry is enough for now).
- Dark mode, new features, or visual redesign.
- Lighthouse scores or real-device lab runs (the owner checks one install on a phone).

## Prerequisites

- All feature changes merged (done).

## Impact

- **New files:** `src/app/manifest.ts`, `public/icons/*.png`, `scripts/make-icons.ts`, `src/app/not-found.tsx`, `src/app/error.tsx`, `src/app/global-error.tsx`, per-route `metadata`, `tests/e2e/quality.spec.ts`.
- **Changed:** tab bar behavior while offline, possibly CSS sizes found by the sweep.
- No server, schema, route, or dependency changes. Initial JS per route must stay at or under 150 KiB gzip (`/` is at 149.1 KiB, so nothing is added to it).
