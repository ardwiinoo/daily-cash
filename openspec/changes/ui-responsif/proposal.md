# Proposal

## Why

The app works and is tidy, but it still feels like a form in a browser instead of an app on a phone. Every screen is one narrow column at any width, on Catat the "Simpan" button hides below the tab bar, sheets cannot be dragged away, sorting categories takes many taps on arrows, and deleting an entry needs a sheet first. Purple is used for buttons, amounts, categories, and drawings alike, so nothing stands out, and categories are words without a picture. The subscription forecast is a list of numbers that does not show what a new subscription does over a year.

The owner asked to put all of these improvements into one change and one pull request.

## What Changes

- **Layout for every width.** Phone: bottom tab bar, one column, safe areas. From 768 px: a side rail and a comfortable centered width. From 1024 px: Ringkasan and Riwayat use two columns. No sideways scrolling from 320 px up.
- **Catat fits one phone screen.** At 360x740 and 390x844 the amount, categories, number pad, and "Simpan" are visible together. A usual entry takes at most 4 taps besides the digits.
- **New main color.** Denim blue replaces purple for buttons, links, focus, and selected choices, on neutral surfaces. Other colors come from the categories. Green and red text keep meaning income and expense. Purple stays only as one of the category colors.
- **Category icons and colors.** Each category has an icon and one of eight pastel colors, shown in Catat, Riwayat, Ringkasan, Langganan, and the pickers. The person chooses from about 80 icons with search in Indonesian. Existing categories get a fitting default without any action.
- **Simpler category settings.** One compact row per category: handle, icon, name. Drag the handle to sort; tapping the row opens the details with name, icon, color, "Pindah ke atas", "Pindah ke bawah", and "Arsipkan".
- **Swipe in Riwayat.** Swiping an entry to the left shows "Ubah" and "Hapus". Deleting offers "Urungkan" as today. Tapping the row still opens the entry.
- **Sheets that behave like a phone app.** Drag down or tap outside to close, a fixed area at the bottom for the main button, content that scrolls inside, and room for the on-screen keyboard. Unsaved input is not lost by accident. From 768 px sheets are centered dialogs.
- **Balance projection in Langganan.** A line of the real balance up to today, then a dashed line that steps down on every subscription charge, for 6 or 12 months. While adding or changing a subscription, the sheet shows the cost per year and the line before and after. It is labeled as an estimate and never changes the balance.
- **Clear feedback.** Buttons show pressed, working, and done; errors appear next to the field they belong to.
- **Way out of the unreadable-data screen.** That screen advises signing out but has no button for it; it gets one.
- **Pictures for review.** The tests save screenshots of every main screen (empty, filled, loading, error) at 360x740, 390x844, 768x1024, and 1280x800 as a CI artifact.

**Data shape:** two optional fields, `icon` and `color`, are added to a category inside the encrypted vault. The owner approved this. No database, API, or encryption change; the server cannot see either field.

Out of scope: dark mode (question for the owner in the design); uploading own pictures as icons; candlestick charts; projecting income or daily spending; a chart, drag, or animation library; caching pages for offline use.

Prerequisite: `grafik-beranimasi` (merged and healthy in production).

## Capabilities

### New Capabilities

- `responsive-layout`: layout and navigation from 320 px to desktop, and the one-screen Catat form.
- `sheets`: how bottom sheets and dialogs open, scroll, close, and protect unsaved input.
- `category-look`: icon and color of a category, their defaults, choosing them, and where they appear.
- `balance-projection`: the estimated balance line in Langganan and in the subscription form.

### Modified Capabilities

- `categories`: category shape gains optional `icon` and `color`; sorting by drag in addition to buttons.
- `history`: quick actions by swiping.
- `design-system`: main color, button states, field errors, and the side rail.
- `summary-charts`: a ring slice uses the color chosen for its category.
- `app-start`: sign-out from the unreadable-data screen.

## Impact

- Code: `src/components` (Sheet, TabBar, Button, Field, Chip, Icon), all screens in `src/components/app`, `src/lib/domain` (categories, chart, new icon list and projection), `src/styles/tokens.css`, skeletons, `scripts/contrast.ts`.
- One development dependency (`lucide-static`, ISC license), used only by a script that writes the chosen icon shapes into the repository. No new runtime dependency.
- Initial JavaScript is at 143.5 of 150 KiB, so icons, projection, and drag code load after the first paint.
- Tests: unit, component, and end to end at four sizes; axe; layout shift; frame rate.
