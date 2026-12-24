## ADDED Requirements

### Requirement: Categories live in the vault
The category list SHALL be stored only inside the encrypted vault as objects `{id, name, type, archived, order}` where `id` is a stable short string, `name` has 1 to 20 characters, `type` is `out`, `in`, or `both`, and `archived` is a boolean. There SHALL be at most 30 categories. Entries SHALL refer to a category by `id`. The server SHALL never see a category name.

#### Scenario: Defaults for a new vault
- **WHEN** a default vault is created
- **THEN** it holds the expense categories Makan, Transport, Belanja, Tagihan, Hiburan, Kesehatan, Lainnya and the income categories Gaji, Lainnya masuk, each with a unique id and order 0 to 8

#### Scenario: Names stay out of the network
- **WHEN** a category is added with the name "Kopi"
- **THEN** no request body contains `Kopi`

### Requirement: Add and rename categories
The user SHALL be able to add a category and rename an existing one. Names SHALL be trimmed, SHALL be unique among non-archived categories of the same type ignoring case, and SHALL NOT be empty. Renaming SHALL keep the id so existing entries keep their category.

#### Scenario: Add
- **WHEN** the user adds "Kopi" as an expense category
- **THEN** it appears at the end of the expense chips and the vault version increases by 1

#### Scenario: Duplicate name
- **WHEN** the user adds "makan" while "Makan" exists as an active expense category
- **THEN** it is refused with a gentle message and nothing is written

#### Scenario: Rename keeps history
- **WHEN** "Makan" is renamed to "Makan & minum" and history is opened
- **THEN** earlier entries in that category now show "Makan & minum"

#### Scenario: Limit
- **WHEN** 30 categories exist and the user adds one more
- **THEN** it is refused with a message that the limit is reached

### Requirement: Archive instead of delete
Categories SHALL NOT be deleted. The user SHALL be able to archive and restore a category. Archived categories SHALL NOT appear in the Catat chips but SHALL still name their old entries in history, edit, and export. An archived category used by an entry being edited SHALL still be selectable for that entry.

#### Scenario: Archive hides it for new entries only
- **WHEN** "Hiburan" is archived
- **THEN** it is not offered on the Catat screen and old Hiburan entries still show "Hiburan"

#### Scenario: Restore
- **WHEN** an archived category is restored
- **THEN** it appears again at its old position

#### Scenario: The last active category of a type
- **WHEN** the user tries to archive the only active income category
- **THEN** it is refused with a gentle message

### Requirement: Order
The user SHALL be able to move a category up or down within its type; the order SHALL be saved in the vault and used by the Catat chips and the category settings list. Reordering SHALL work with buttons, not only with drag.

#### Scenario: Move up
- **WHEN** the third active expense category is moved up once
- **THEN** it is second in the chips and the vault is saved with new order values

#### Scenario: Keyboard access
- **WHEN** a user with only a keyboard opens the category settings
- **THEN** every add, rename, archive, restore, and move action can be reached and operated

### Requirement: Vault edits survive concurrent devices
Every category change SHALL be written with `expected_version`. On a version conflict the app SHALL re-read the vault, re-apply the same change to the new content, and retry up to 3 times, and SHALL report a gentle error instead of overwriting when it still fails.

#### Scenario: Two devices add different categories
- **WHEN** device A adds "Kopi" and device B adds "Pulsa" from the same starting version
- **THEN** the final vault contains both categories

#### Scenario: Same name from two devices
- **WHEN** both devices add "Kopi"
- **THEN** the final vault contains one "Kopi" and the second device shows it as already there

#### Scenario: Unreadable vault is never overwritten
- **WHEN** the downloaded vault cannot be decrypted
- **THEN** category settings show an error and write nothing
