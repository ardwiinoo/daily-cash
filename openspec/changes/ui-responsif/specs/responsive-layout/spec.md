# Spec Delta

## Purpose

Defines how the app uses the space of a phone, a tablet, and a desktop, and that the most used form fits one phone screen.

## ADDED Requirements

### Requirement: Navigation fits the width
Below 768 px the five destinations SHALL be in a bottom tab bar that respects the safe area. From 768 px they SHALL be in a rail at the left side and the bottom bar SHALL be gone. There SHALL be exactly one navigation in the accessibility tree at any width, with the same order, labels, badge, and current mark.

#### Scenario: Phone
- **WHEN** the app is opened at 390x844
- **THEN** the tab bar is at the bottom and no rail exists

#### Scenario: Tablet and desktop
- **WHEN** the app is opened at 768x1024 or 1280x800
- **THEN** the rail is at the left, no bar is at the bottom, and the content does not lie under the rail

#### Scenario: Turning the device
- **WHEN** the width changes from 390 to 844 px while an amount is typed on Catat
- **THEN** the navigation moves and the typed amount is still there

### Requirement: Content has a comfortable width
Forms and lists SHALL have a maximum width and be centered in the space beside the rail. From 1024 px Ringkasan SHALL show its sections in two columns, and Riwayat SHALL show search and filters in one column and the entries in the other. The reading and focus order SHALL match the visual order.

#### Scenario: Two columns
- **WHEN** Ringkasan with data is opened at 1280x800
- **THEN** two sections are side by side and neither is wider than the token for the maximum width

#### Scenario: No sideways scrolling
- **WHEN** each main screen, filled and empty, is opened at 320, 360, 390, 768, 1024, and 1280 px
- **THEN** the page is not wider than the window

### Requirement: Catat fits one phone screen
At 360x740 and 390x844, with the nine default categories and no notice shown, the amount, the categories, the date choices, the number pad, and "Simpan" SHALL be fully visible without scrolling and not covered by the tab bar. With more content or a smaller window the form SHALL scroll and "Simpan" SHALL stay visible above the tab bar.

#### Scenario: Everything in view
- **WHEN** Catat is opened at 360x740
- **THEN** every number key and "Simpan" are inside the window and above the tab bar

#### Scenario: Many categories
- **WHEN** 20 expense categories exist
- **THEN** the first ones in the person's order and "Semua" are shown, "Semua" opens the full list, and a category chosen there is shown as selected on the form

#### Scenario: Few taps
- **WHEN** the person records an expense of today in a visible category
- **THEN** it takes at most the digits, one tap on the category, and one tap on "Simpan"

### Requirement: Comfortable touch
Every control on a phone SHALL be at least 44 px high and wide, and text inputs SHALL use at least 16 px text.

#### Scenario: Measured sizes
- **WHEN** the controls of each main screen and sheet are measured at 360 px
- **THEN** each is at least 44 by 44 px, except links inside a sentence

### Requirement: Screens can be reviewed as pictures
The end-to-end tests SHALL save screenshots of Catat, Riwayat, Ringkasan, Langganan, and Profil in the states empty, filled, loading, and error at 360x740, 390x844, 768x1024, and 1280x800, using synthetic data only, and CI SHALL keep them as an artifact.

#### Scenario: Artifact
- **WHEN** CI runs for a pull request
- **THEN** an artifact with a picture per screen, state, and size can be downloaded, also when a test failed
