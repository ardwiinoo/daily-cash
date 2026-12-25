# Design

## Context

See proposal.md for motivation. What shapes the approach:

- Charts are our own SVG, a fixed product decision. No chart library.
- `RingkasanBody` and `Charts` are already in an on-demand chunk, so new chart code does not count toward the initial JavaScript.
- Bars are drawn in a `viewBox` that scales with the width (`height: auto`). At 390 px the daily chart is only about 46 px high, and it grows with the width.
- The screen first loads six months (`range`), then all entries (`everything`). Figures are computed from `everything ?? range`. Nothing tracks which months `range` covers, which is the cause of the false empty month.
- Slices get their tone from their position after sorting by amount, so a category changes color between months.
- Global rules limit motion to `transform` and `opacity` in 150–250 ms; tokens become 0 under reduced motion.

## Goals / Non-Goals

**Goals:** one mechanism for entrance and month change; values readable with a thumb; no change to any figure.

**Non-Goals:** zooming, comparing two selections, linking a day to Riwayat, animating the legend order.

## Decisions

1. **Bars are full-height shapes moved down by `translateY`.** Each bar is as tall as the plot and is shifted down by the part it does not need; the plot clips the rest. A CSS transition on `transform` then covers the entrance (from fully down), and the month change (from the old value). Outline, corners, and pattern are never distorted.
   - Rejected: `scaleY`. It squeezes the pattern and the rounded top. Animating `height` causes layout or paint work per bar and is not allowed by the motion rule.

2. **No `viewBox` for bars.** Positions and widths are percentages of the plot, height is a token (`--chart-height`), so outlines and corners stay true at any width without measuring in JavaScript.
   - Rejected: `ResizeObserver` with computed pixels. More code and a second render for the same result.

3. **The ring is revealed by a mask.** The slices stay as they are, with their outlines. A thick circle in a `mask` is drawn with `stroke-dashoffset` from the top, which uncovers them clockwise. A month change plays the sweep again in 400 ms.
   - Rejected: each slice as its own dashed stroke. It loses the outline that the design system requires.
   - Rejected: morphing slice angles. Slices appear, disappear, and change order between months, which reads as noise.

4. **Seen state.** A small hook with `IntersectionObserver` (30%) sets a chart to "seen" once per visit. Without the observer the chart starts as seen. Movement is triggered by changed values, not by renders: since the CSS transition depends only on the bar's offset, a reload with equal figures changes nothing. The ring compares a key built from its amounts.

5. **Timing tokens.** `--motion-chart` 400 ms and `--motion-chart-spread` 300 ms, the total delay shared by all bars of a chart, so 6 and 31 bars both finish within 700 ms. Month changes use no spread. Both are 0 under reduced motion.

6. **Counting writes text directly.** One hook runs `requestAnimationFrame` and writes to the text node, without React renders per frame. It reads its duration from the token, so reduced motion ends it at once. The counting text is `aria-hidden`, next to a visually hidden final amount. An invisible copy of the final amount reserves the space, and tabular figures keep digits in place. A hidden tab stops frames, so the end value is also set by a timer.

7. **Values appear in a fixed line, not in a floating tooltip.** On a phone a tooltip sits under the finger or runs off the edge, and 31 days on 288 px give 9 px per bar. The whole plot is one touch area: the nearest day is picked, `touch-action: pan-y` leaves vertical swipes to the page. A mouse previews on hover; a tap or click keeps the choice.

8. **Each bar chart is a `role="slider"`** with the date and amount in `aria-valuetext`. This gives one tab stop, arrow keys, and an announcement per step.
   - Rejected: a native range input laid over the plot. Its thumb does not line up with the bars, and tapping its track is unreliable on iOS.
   - Rejected: one button per day. That is 31 tab stops with targets far below 44 px.

9. **Legend rows are buttons** with `aria-pressed`; slices react to a pointer only, because the rows already offer the same to a keyboard. Fading other slices uses `opacity`; the selected slice also gets a thicker outline.

10. **Color by category.** A pure function takes the vault's category order: the preferred tone is the position modulo 6, and on a collision within one ring the next free tone is used. "Lainnya gabungan" and "Tanpa kategori" use sage and mawar, which no category uses. Colors can still differ between months when two categories collide, which needs more than 6 categories.

11. **Pattern for expenses.** Diagonal hatching in the ink color over the fill, only in the six-month chart, where two series stand side by side. The key uses the same swatch.

12. **Bars stay bars for six months.** Income and expenses are separate monthly totals compared side by side. A line would suggest values between months.

13. **Coverage.** The loaded range is stored with its first and last month. A month is known when `everything` is present or its six months lie inside the range. Unknown months show the existing skeleton. While offline the present notice remains and no empty message is shown.

14. **Target bars** become a `role="progressbar"` element with a fill moved by `translateX`, because the native `progress` element cannot be animated consistently across browsers.

15. **Own pickers open in the existing Sheet, also from inside another sheet.** Native `dialog` elements stack, trap focus, close with Esc one at a time, and return focus to the field. The calendar needs the full width for 44 px days on a 320 px phone.
   - Rejected: floating dropdowns. They need positioning code, get cut off inside a sheet, and are small on a phone.
   - Rejected: a component library. It adds dependencies and its own styling system for five controls.

16. **Two or three fixed choices are chips, longer lists are a choice list.** "Tiap bulan / Tiap tahun" and the kind of a category take one tap instead of three.

17. **Choosing closes the picker.** A day or an option is final on tap; there is no extra confirmation. Time has two parts, so it closes with "Pakai jam ini". Minutes come in steps of 5; a stored minute outside the steps stays available.

18. **Filters apply at once.** The sheet changes the list behind it and "Lihat hasil" only closes it. Active filters appear as chips that remove themselves, so a filter is never active unseen.

19. **Rhythm by tokens.** Between sections 24 px, inside a section 12 px, inside a card 16 px, page edge 16 px. Charts are not put in cards, because a card would cost 32 of 288 px on a small phone.

20. **A selected chip swaps ink and fill** (light text on the ink color) instead of only being underlined. `aria-pressed` stays, and the contrast script checks the new pairs.

## Security impact

None on authentication, encryption, or data shape. Removing the sentence in Profil changes what people are told, not what is protected: end-to-end encryption still does not protect against whoever ships the app's code. That limit stays recorded in the design of `auth-e2ee`. No request, stored value, or log is added. The existing scenario that a month change sends nothing but a date range remains covered by its test.

## Risks / Trade-offs

- [Masks and patterns are repainted by the processor while moving] → task 1.2 measures a prototype first. If the ring stays below 55 frames per second, fall back to fading slices in one after another.
- [Frame rates on shared CI machines vary] → the figure of 55 is measured locally on the reference profile and reported in the PR; the automated test fails only below 30.
- [For up to 700 ms the screen shows amounts that are not real] → they are visual only, end on the exact value, and are hidden from assistive technology.
- [Existing tests look up amounts by text and would find the hidden copies] → amounts keep one accessible text; tests are adapted where needed.
- [Colors of existing users' categories change once] → accepted; they are stable from then on.

## Migration Plan

No data change. Rollback is the previous image.

## Workflow note

The delta for `design-system` builds on the text from `transisi-dan-onboarding`. Archive that change first.
