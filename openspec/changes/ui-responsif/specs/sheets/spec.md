# Spec Delta

## Purpose

Defines how sheets open, scroll, and close so that they feel natural under a thumb and never lose input by accident.

## ADDED Requirements

### Requirement: Sheets close the way people expect
A sheet SHALL close by dragging it down, by a tap outside it, by Esc or the system's back request where the browser offers one, and by a visible button. While dragged it SHALL follow the finger; released after more than a quarter of its height or with a quick downward flick it SHALL close, otherwise it SHALL return. Only the topmost sheet SHALL react.

#### Scenario: Drag to close
- **WHEN** a sheet is dragged down by 40% of its height and released
- **THEN** it closes and the focus returns to the control that opened it

#### Scenario: Small drag
- **WHEN** a sheet is dragged down by 5% slowly and released
- **THEN** it returns to its place and stays open

#### Scenario: Scrolled content
- **WHEN** the content of a sheet is scrolled halfway and the finger moves down on the content
- **THEN** the content scrolls and the sheet does not move

#### Scenario: Tap outside
- **WHEN** the area outside the top one of two open sheets is tapped
- **THEN** only the top sheet closes

### Requirement: The main action stays in reach
A sheet SHALL be at most 90% of the visible height. Its title and its main actions SHALL stay in place while the content between them scrolls. When the on-screen keyboard is open, the focused field and the main action SHALL both be visible.

#### Scenario: Long form
- **WHEN** "Tambah langganan" is open at 360x740
- **THEN** "Simpan" is visible without scrolling and the last field can be reached by scrolling

#### Scenario: Keyboard open
- **WHEN** the visible height shrinks to 400 px while the name field has the focus
- **THEN** the field and "Simpan" are inside the visible area

### Requirement: Unsaved input is protected
When a form in a sheet has changed, closing by drag, by a tap outside, or by Esc SHALL NOT discard it at once. The sheet SHALL stay and ask "Buang perubahan?" with "Buang" and "Lanjut mengisi". Sheets without changes SHALL close at once.

#### Scenario: Changed form
- **WHEN** a name was typed in "Tambah langganan" and the sheet is dragged down
- **THEN** the sheet returns, the question is shown and announced, and "Lanjut mengisi" keeps the typed name

#### Scenario: Unchanged form
- **WHEN** nothing was changed and the area outside is tapped
- **THEN** the sheet closes without a question

### Requirement: Sheets are dialogs on wide screens
From 768 px a sheet SHALL be a centered dialog with a close button and without a drag handle. All other rules SHALL stay the same.

#### Scenario: Desktop
- **WHEN** an entry is opened at 1280x800
- **THEN** the dialog is centered, has a close button named "Tutup", and passes axe

### Requirement: Sheets are smooth
Opening, dragging, and closing SHALL change only `transform` and `opacity` and SHALL NOT shift the page behind. The page behind SHALL NOT scroll while a sheet is open. Under reduced motion a sheet SHALL appear and disappear without a slide; dragging SHALL still follow the finger.

#### Scenario: Page behind
- **WHEN** a sheet is opened and closed on a scrolled Riwayat
- **THEN** the scroll position is unchanged and the layout shift is 0

#### Scenario: Reduced motion
- **WHEN** reduced motion is on and a sheet is closed
- **THEN** no animation runs
