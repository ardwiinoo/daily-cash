# Spec Delta

## ADDED Requirements

### Requirement: Choices on Catat unfold in place
The categories, the date, and the note SHALL each take one folded row or part of one, and unfold directly below without covering the amount. At most one SHALL be unfolded at a time. Choosing a category or a date SHALL fold its part and return focus to the button that opened it. The buttons SHALL state whether they are unfolded to assistive technology, and nothing SHALL move under `prefers-reduced-motion`.

#### Scenario: One at a time
- **WHEN** the dates are unfolded and the person taps "Semua"
- **THEN** the dates fold and the categories unfold

#### Scenario: Nothing typed is lost
- **WHEN** parts are unfolded and folded with an amount and a note present
- **THEN** both are unchanged

#### Scenario: Keyboard and screen reader
- **WHEN** the parts are used with only a keyboard, and axe runs with each of them unfolded at 320 pixels wide
- **THEN** every choice can be reached and made, and there are no WCAG A or AA violations

#### Scenario: Loading
- **WHEN** the skeleton of Catat is replaced by the form
- **THEN** the amount, rows, and number pad do not move

## MODIFIED Requirements

### Requirement: Catat fits one phone screen
At 320x640, 360x740, and 390x844, with everything folded and no notice shown, the amount, the categories, the date and note buttons, the number pad, and "Simpan" SHALL be fully visible without scrolling and not covered by the tab bar. One row SHALL show the first three categories in the person's order and "Semua", which unfolds all others and "Kelola kategori". With more content or a smaller window the form SHALL scroll and "Simpan" SHALL stay visible above the tab bar.

#### Scenario: Everything in view
- **WHEN** Catat is opened at 320x640 and at 360x740
- **THEN** every number key and "Simpan" are inside the window, above the tab bar, and not covered

#### Scenario: Many categories
- **WHEN** 20 expense categories exist
- **THEN** the first three in the person's order and "Semua" are shown, "Semua" unfolds all 20, and a category chosen there is shown as selected in the folded row

#### Scenario: Few taps
- **WHEN** the person records an expense of today in a visible category
- **THEN** it takes at most the digits, one tap on the category, and one tap on "Simpan"
