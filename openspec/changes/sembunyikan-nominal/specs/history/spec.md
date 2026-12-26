# Spec Delta

## MODIFIED Requirements

### Requirement: Quick actions by swiping
On touch devices swiping an entry to the left SHALL show "Ubah" and "Hapus" beside it. The row SHALL follow the finger and settle open or closed on release. At most one row SHALL be open; a tap elsewhere, scrolling, or swiping back SHALL close it. A swipe alone SHALL never delete. "Hapus" SHALL ask first, then delete the entry and show "Urungkan" as when deleting from the entry's sheet. Tapping a closed row SHALL open the entry as before. Every action SHALL also be available without swiping.

#### Scenario: Delete and undo
- **WHEN** an entry is swiped to the left, "Hapus" is tapped and confirmed, and then "Urungkan" is tapped
- **THEN** the entry disappears and comes back with the same id, amount, category, note, and date

#### Scenario: Long swipe
- **WHEN** an entry is swiped across the whole width of the screen
- **THEN** the actions are shown and nothing is deleted

#### Scenario: Scrolling the list
- **WHEN** the finger moves mostly up or down on an entry
- **THEN** the page scrolls and no row opens

#### Scenario: One at a time
- **WHEN** a row is open and another one is swiped
- **THEN** the first one closes

#### Scenario: Hidden actions are not in the way
- **WHEN** no row is open and the list is used with a keyboard or a screen reader
- **THEN** each entry is one stop, and changing and deleting are reached by opening the entry

#### Scenario: Offline
- **WHEN** "Hapus" is tapped and confirmed while offline
- **THEN** the entry disappears at once and is deleted on the server when the connection returns
