## ADDED Requirements

### Requirement: Summary counts real records only
The Ringkasan screen SHALL compute every figure (cards, balance, donut, bars, comparison, biggest spending) from entries that exist. A subscription charge that has not been marked paid SHALL NOT appear in any of them; it MAY appear only in clearly labelled forecast rows (for example the "Langganan menunggu" row in the target card).

#### Scenario: Pending subscription is not spending
- **WHEN** this month has an expense of Rp 600.000 and a pending subscription charge of Rp 99.000
- **THEN** the month's expenses show Rp 600.000 and the donut totals Rp 600.000

#### Scenario: Paid subscription counts
- **WHEN** the user marks a Rp 186.000 charge paid with a date in this month
- **THEN** this month's expenses increase by Rp 186.000 and the category donut includes it under the subscription's category

#### Scenario: Unreadable entries
- **WHEN** an entry cannot be decrypted
- **THEN** it is excluded from every figure and the screen says how many entries could not be opened

### Requirement: Month cards and balance
The screen SHALL show, for the selected month, income, expenses, and their difference, and SHALL show the total balance (all income minus all expenses over all entries, regardless of month) separately. The month defaults to the current month and the user can move to earlier months and back, but not past the current month.

#### Scenario: Month figures
- **WHEN** December 2026 has income Rp 5.000.000 and expenses Rp 1.250.000
- **THEN** the cards show Masuk Rp 5.000.000, Keluar Rp 1.250.000, and Selisih Rp 3.750.000

#### Scenario: Balance spans months
- **WHEN** November has net +Rp 1.000.000 and December has net +Rp 3.750.000
- **THEN** the balance is Rp 4.750.000 whichever month is selected

#### Scenario: Negative difference
- **WHEN** a month's expenses exceed its income
- **THEN** the difference is shown with a minus sign and a text label, not only a color

### Requirement: Category donut
The screen SHALL show a donut of the selected month's expenses by category with a legend listing each category's name, amount, and percentage. At most 6 categories are shown separately; the rest are combined as "Lainnya gabungan". The donut SHALL be our own SVG, SHALL have a visible border on every slice in the text color of its tone, and SHALL be accompanied by a text list so it is readable without seeing color.

#### Scenario: Slices and legend
- **WHEN** expenses are Makan Rp 300.000, Transport Rp 100.000 (total Rp 400.000)
- **THEN** the legend shows Makan 75% and Transport 25%

#### Scenario: More than six categories
- **WHEN** eight categories have expenses
- **THEN** the five largest are shown, and the other three are combined into one "Lainnya gabungan" slice

#### Scenario: Archived or missing category
- **WHEN** an entry points to an archived category or an unknown id
- **THEN** it is shown under the archived category's name, or under "Tanpa kategori"

#### Scenario: No expenses
- **WHEN** the selected month has no expenses
- **THEN** a gentle empty message replaces the donut

### Requirement: Daily bars and six-month comparison
The screen SHALL show expenses per day of the selected month as bars, and expenses and income for the last six months ending at the selected month as grouped bars. Both SHALL have a text alternative with the numbers.

#### Scenario: Daily bars
- **WHEN** expenses are Rp 15.000 on the 3rd and Rp 40.000 on the 5th
- **THEN** the bars for day 3 and day 5 are drawn in proportion, and the text alternative lists both days

#### Scenario: Six months
- **WHEN** the selected month is December 2026
- **THEN** the comparison covers July to December 2026, with months that have no entries shown as zero

### Requirement: Biggest spending
The screen SHALL show the category with the largest expense total and the day with the largest expense total in the selected month, using real expenses only. Ties are broken by the earlier day or the first category in the list order.

#### Scenario: Biggest category and day
- **WHEN** Makan totals Rp 300.000 and the largest single day is the 5th with Rp 120.000
- **THEN** the panel names "Makan" and the 5th with their amounts

#### Scenario: Nothing to show
- **WHEN** the month has no expenses
- **THEN** the panel is not shown

### Requirement: Summary is computed on the device
The summary SHALL be built after decrypting entries on the device. The server SHALL receive no request that depends on a figure, a month choice, or a category. Loading the 6-month range and the balance SHALL show progress and keep working offline from the entries already known plus the offline queue.

#### Scenario: No summary data on the wire
- **WHEN** the user opens Ringkasan and changes months
- **THEN** the only requests are the standard entries listing by date range, with no category, amount, or month label in any body

#### Scenario: Offline
- **WHEN** the device is offline
- **THEN** the screen shows what the queue and the last loaded data allow and says the figures may be incomplete
