# Proposal

## Why

The app now opens reliably, but it opens on a line of plain text, swaps screens abruptly, and gives a new person no hint about what to do first. Opening, reloading, and changing tabs should feel continuous, and a first-time user should understand the four ideas that make Kas Harian different within a minute.

## What Changes

- The text "Sebentar ya, lagi menyiapkan…" disappears. The server sends the title, the tab bar, and a skeleton shaped like the screen; the real content replaces it with a short fade and slide.
- Riwayat, Ringkasan, Langganan, and Profil also show skeletons while their data loads, instead of an empty page that fills in later. A skeleton that waits too long ends in the usual error with "Coba lagi".
- Tapping a tab shows the next screen's skeleton at once instead of waiting for the server.
- One set of motion rules (duration, easing, stagger) as tokens, removed entirely under reduced motion.
- A four-step guide, shown once, skippable at any step, and available again from Profil. It includes how to install the app on the home screen.
- "Pengeluaran per kategori" in Ringkasan is laid out again: the total inside the ring, and a full-width legend with aligned amounts and shares. The names were squeezed to one letter per line on phones.
- Friendly empty states with a small drawing and one action in Catat, Riwayat, Ringkasan, and Langganan.

Out of scope: chart animation (`grafik-beranimasi`); tablet and desktop layout, button feedback, and typography (`ui-responsif`); dark mode; opening another screen while offline; database or API changes.

Prerequisites: `perbaiki-muat-awal` (merged), which provides the bounded start and its error screen.

## Capabilities

### New Capabilities

- `app-shell`: the frame around every signed-in screen: what is visible before content is ready, how content replaces it, and how screens change.
- `onboarding`: the short guide for new people, when it appears, and how the app remembers that it was seen.
- `empty-states`: what each screen says and offers when there is nothing to show yet.
- `category-breakdown`: how the share of each category is laid out so that it can be read on a phone.

### Modified Capabilities

- `design-system`: "Motion respects user preference" gains the allowed properties, the stagger limit, and a rule for looping loading placeholders.

## Impact

- Code: `src/app/(app)/*` (pages, `loading.tsx` files, a route group for Catat), `src/components/app/*`, new skeleton, guide, and illustration components, `src/styles/tokens.css`, `src/lib/client/queue-store.ts` (one more local marker), and time limits on the reads that fill a screen.
- Data: one optional boolean inside the encrypted `vault.prefs`. No server, API, or migration change.
- JavaScript: `/` is at 149.4 of 150 KiB. The Catat and Riwayat bodies move to on-demand chunks to make room.
- Dependencies: none added.
- Tests: every end-to-end helper that signs up has to close the guide.
