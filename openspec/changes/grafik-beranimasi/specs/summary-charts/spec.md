# Spec Delta

## Purpose

Defines how the charts of Ringkasan appear, move between months, and answer to touch, pointer, keyboard, and screen reader, so that every value can be read without guessing.

## ADDED Requirements

### Requirement: Charts draw themselves once in view
Each chart SHALL play its entrance once per visit, when at least 30% of it is first visible: the ring sweeps clockwise from the top, bars rise from the base line from left to right. An entrance SHALL take 400–700 ms in total. It SHALL NOT play again when the chart is scrolled away and back, or when a reload brings the same figures. A chart SHALL never stay hidden because its entrance did not run.

#### Scenario: Below the fold
- **WHEN** Ringkasan opens on a 390x844 screen and the six-month chart is below the visible part
- **THEN** it plays its entrance when it is scrolled into view, and not before

#### Scenario: Scrolled back
- **WHEN** a chart that has played is scrolled away and back
- **THEN** it is shown in its final state without movement

#### Scenario: Same figures again
- **WHEN** the all-time entries finish loading and the figures of the shown month are unchanged
- **THEN** no chart moves

#### Scenario: Visibility cannot be observed
- **WHEN** the browser does not offer a way to observe visibility
- **THEN** the charts are shown in their final state

### Requirement: Main figures count up
On the first load the amounts for Masuk, Keluar, and Selisih, the total inside the ring, and the daily allowance SHALL count from 0 to their value within 700 ms, and SHALL end on the exact amount. Assistive technology SHALL be given only the final amount. Counting SHALL NOT move surrounding content.

#### Scenario: Exact end value
- **WHEN** the month's expenses are Rp 464.000 and counting has ended
- **THEN** the card and the ring show exactly "Rp 464.000"

#### Scenario: Screen reader
- **WHEN** a screen reader reads the card during the count
- **THEN** it finds "Rp 464.000" and no intermediate amount

#### Scenario: No shift
- **WHEN** the figures count up on a 360 px wide screen
- **THEN** the layout shift caused by the count is 0

### Requirement: Reduced motion shows the final state
Under `prefers-reduced-motion: reduce`, charts, target bars, and figures SHALL be shown in their final state at once, on entrance and on a month change. Reading values SHALL work the same.

#### Scenario: Nothing moves
- **WHEN** the browser reports `prefers-reduced-motion: reduce` and Ringkasan opens with data
- **THEN** no animation or transition runs, and the first amount shown is the final one

### Requirement: Bar values can be read directly
The daily and six-month charts SHALL let a person pick a day or a month by tapping, dragging sideways, hovering with a mouse, or with the arrow keys, Home, and End. The picked bar SHALL be marked by more than color, and its label and amounts SHALL appear in a line above the chart whose space is always reserved. Vertical scrolling that starts on a chart SHALL still work. Esc SHALL clear the choice.

#### Scenario: Tap a day
- **WHEN** a person taps the position of 5 December, which has Rp 40.000
- **THEN** the line above the chart reads "5 Desember: Rp 40.000" and stays after the finger is lifted

#### Scenario: Drag across days
- **WHEN** a person drags sideways from day 5 to day 9
- **THEN** the line follows the finger and ends on day 9, and the page does not scroll

#### Scenario: Scroll from a chart
- **WHEN** a person swipes up starting on the daily chart
- **THEN** the page scrolls

#### Scenario: A month
- **WHEN** a person picks November 2026 with income Rp 5.000.000 and expenses Rp 1.250.000
- **THEN** the line shows "Nov 2026", "Masuk Rp 5.000.000", and "Keluar Rp 1.250.000"

#### Scenario: Keyboard and screen reader
- **WHEN** the daily chart has focus on day 5 and the right arrow is pressed
- **THEN** day 6 is picked and announced with its date and amount, "Rp 0" when nothing was spent

#### Scenario: Nothing picked
- **WHEN** no day is picked
- **THEN** the line reads "Sentuh grafik untuk melihat angkanya." and picking a day moves nothing on the page

### Requirement: Category values can be read directly
Tapping a slice or its legend row SHALL select that category: its name, amount, and share take the place of the total inside the ring, and the other slices fade. Selecting it again, or Esc, SHALL bring the total back. Legend rows SHALL be buttons at least 44 px high that report whether they are selected.

#### Scenario: Select from the legend
- **WHEN** a person taps the row "Makan" with Rp 300.000 of Rp 400.000
- **THEN** the ring shows "Makan", "Rp 300.000", and "75%", and the row is marked as selected

#### Scenario: Select a slice
- **WHEN** a person taps the slice of Transport in the ring
- **THEN** the row "Transport" is marked as selected

#### Scenario: Back to the total
- **WHEN** the selected category is tapped again
- **THEN** the ring shows "Total keluar" and the month's total

#### Scenario: Long name
- **WHEN** the selected category is named "Kebutuhan rumah tgg" with Rp 12.500.000
- **THEN** all text stays inside the ring without overlapping

### Requirement: Bars have a scale and labels
The daily chart SHALL name its highest amount and label days 1, 8, 15, 22, and the last day. The six-month chart SHALL name its highest amount, label every month, and show a key for "Masuk" and "Keluar". Charts SHALL keep a fixed height at every width, and their bars SHALL NOT be stretched or distorted.

#### Scenario: Highest amount
- **WHEN** the largest daily expense of the month is Rp 120.000
- **THEN** the top of the daily chart is labelled "Rp 120.000"

#### Scenario: Labels fit
- **WHEN** the screen is 320 px wide
- **THEN** no labels overlap and the page does not scroll sideways

#### Scenario: Wide screen
- **WHEN** the screen is 1280 px wide
- **THEN** the charts are as high as at 390 px and bar outlines are 1.5 px on every side

#### Scenario: Small amount next to a large one
- **WHEN** one day has Rp 1.000 and another Rp 12.500.000
- **THEN** the small day still has a visible bar at least 2 px high, and a day without expenses has none

### Requirement: Color is never the only cue
Every slice and bar SHALL have an outline in the ink color of its tone. Expense bars in the six-month chart SHALL also carry a pattern that income bars do not, and the key SHALL show it.

#### Scenario: Without color
- **WHEN** the six-month chart is viewed in grayscale
- **THEN** income and expenses can be told apart by the pattern and matched to the key

### Requirement: A category keeps its color
A category's color in the ring SHALL depend on the category and not on its rank, so it stays the same when the month or the order changes. Two slices of one ring SHALL NOT share a color. "Lainnya gabungan" SHALL always have its own color.

#### Scenario: Rank changes
- **WHEN** Makan is the largest category in December and the second largest in November
- **THEN** Makan has the same color in both months

#### Scenario: Two categories with the same preferred color
- **WHEN** two categories in one ring would get the same color
- **THEN** the later one in the category list gets the next free color

### Requirement: Months change smoothly
When the month changes and its data is already on the device, bars and figures SHALL move from the old values to the new within 400 ms, and the ring SHALL be drawn again. A selection SHALL be cleared. Quick repeated changes SHALL end on the month in the heading, without waiting for earlier movements.

#### Scenario: To the previous month
- **WHEN** the person taps "Bulan sebelumnya" and November's entries are already loaded
- **THEN** bars and figures move to November's values within 400 ms, without a placeholder

#### Scenario: Quick taps
- **WHEN** the person taps "Bulan sebelumnya" three times within 300 ms in December
- **THEN** the heading, figures, and charts all end on September

#### Scenario: Fewer days
- **WHEN** the month changes from December to November
- **THEN** the daily chart has 30 places and its last label is 30

### Requirement: Unknown months are not shown as empty
While the entries needed for the chosen month are not on the device, Ringkasan SHALL show placeholders. It SHALL NOT show zeros, figures of another month, or an empty message under that month's heading. If loading fails, the usual error with "Coba lagi" SHALL be shown instead.

#### Scenario: Before everything is loaded
- **WHEN** only July to December are loaded and the person moves back to June, whose entries need 2 seconds
- **THEN** placeholders are shown for 2 seconds, and "Belum ada catatan di bulan ini." is not

#### Scenario: Load fails
- **WHEN** the request for that month fails while online
- **THEN** "Belum bisa memuat ringkasan. Coba lagi sebentar lagi ya." is shown with "Coba lagi" and no figures

### Requirement: A month without expenses has its own message
When a month has income but no expenses, one message SHALL replace both the ring and the daily chart. The six-month chart SHALL remain.

#### Scenario: Only income
- **WHEN** December has income of Rp 5.000.000 and no expenses
- **THEN** "Belum ada pengeluaran di bulan ini." appears once, no daily chart is shown, and the six-month chart shows the income

### Requirement: Target progress follows the same motion
The bars for the monthly target and the category targets SHALL fill from 0 when first seen and move to the new value on a change. They SHALL keep their name and value for assistive technology and SHALL be full, not longer, above 100%, while the text shows the real percentage.

#### Scenario: Over the target
- **WHEN** Rp 105.000 of a target of Rp 100.000 is used
- **THEN** the bar is full and the text reads "105%"

### Requirement: Text alternatives remain
Every chart SHALL keep a text alternative with all of its numbers: the legend, the list per day, and the table per month. Ringkasan SHALL have no axe WCAG A/AA violations with nothing selected, with a selection, and in empty states.

#### Scenario: Axe with a selection
- **WHEN** a day, a month, and a category are selected and axe runs
- **THEN** there are no violations

#### Scenario: Numbers without the chart
- **WHEN** a person opens "Lihat angka per hari"
- **THEN** every day with expenses is listed with its amount

### Requirement: Charts stay light and smooth
Chart motion SHALL cause no layout shift and SHALL average at least 55 frames per second on the reference profile (processor slowed 4 times). Chart code SHALL be loaded only for Ringkasan.

#### Scenario: Smooth entrance
- **WHEN** a month with 31 days of expenses and 6 categories is drawn on the reference profile
- **THEN** the average is at least 55 frames per second and the layout shift is 0

#### Scenario: Other screens
- **WHEN** a person opens Catat, Riwayat, Langganan, or Profil directly
- **THEN** no chart code is downloaded
