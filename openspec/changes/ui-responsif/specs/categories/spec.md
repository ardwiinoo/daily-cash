# Spec Delta

## MODIFIED Requirements

### Requirement: Categories live in the vault
The category list SHALL be stored only inside the encrypted vault as objects `{id, name, type, archived, order, icon?, color?}` where `id` is a stable short string, `name` has 1 to 20 characters, `type` is `out`, `in`, or `both`, `archived` is a boolean, `icon` is a short icon name, and `color` is a palette name. `icon` and `color` SHALL be optional; a missing, unknown, or malformed value SHALL NOT make the vault unreadable. There SHALL be at most 30 categories. Entries SHALL refer to a category by `id`. The server SHALL never see a category's name, icon, or color.

#### Scenario: Defaults for a new vault
- **WHEN** a default vault is created
- **THEN** it holds the expense categories Makan, Transport, Belanja, Tagihan, Hiburan, Kesehatan, Lainnya and the income categories Gaji, Lainnya masuk, each with a unique id and order 0 to 8

#### Scenario: Names stay out of the network
- **WHEN** a category is added with the name "Kopi"
- **THEN** no request body contains `Kopi`

#### Scenario: Previous app version
- **WHEN** a vault with icons and colors is changed by the previous version of the app
- **THEN** it opens there, and the icons and colors are still in the vault afterwards

### Requirement: Order
The user SHALL be able to sort categories within their type by dragging a handle and by "Pindah ke atas" and "Pindah ke bawah" in the category's details. The handle SHALL also work with the keyboard. The new order SHALL be shown at once, saved in the vault with one write after the drop, and used by the Catat screen and the category settings list. If saving fails, the old order SHALL come back with a gentle message. Reordering SHALL work with buttons, not only with drag.

#### Scenario: Move up
- **WHEN** the third active expense category is moved up once
- **THEN** it is second on Catat and the vault is saved with new order values

#### Scenario: Drag over several places
- **WHEN** the fifth expense category is dragged to the first place
- **THEN** the others make room while dragging, it is first after the drop, and exactly one vault write is sent

#### Scenario: List longer than the screen
- **WHEN** a category is held at the edge of the scrolling list
- **THEN** the list scrolls on in that direction

#### Scenario: Scrolling is not sorting
- **WHEN** the finger moves up or down on a row outside the handle
- **THEN** the list scrolls and the order does not change

#### Scenario: Saving fails
- **WHEN** the connection is lost before the drop
- **THEN** the old order is shown again with a gentle message

#### Scenario: Changed on another device
- **WHEN** another device added a category since the list was loaded
- **THEN** the move is applied to the new list and the added category is kept

#### Scenario: Keyboard access
- **WHEN** a user with only a keyboard opens the category settings
- **THEN** every add, rename, archive, restore, and move action can be reached and operated, and each move announces the new position
