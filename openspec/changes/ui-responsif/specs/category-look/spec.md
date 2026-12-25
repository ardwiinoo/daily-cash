# Spec Delta

## Purpose

Defines the icon and color of a category, so that people recognize their categories at a glance, while the text stays the name that counts.

## ADDED Requirements

### Requirement: Every category has an icon and a color
Every category SHALL be shown with an icon and one of the eight pastel colors. A category without a stored choice SHALL get a default: a fitting icon for a known name (at least all default categories) and a neutral tag icon otherwise, and a color that depends only on the category's position in the stored list. Showing a default SHALL NOT write the vault. An icon or color name the app does not know SHALL be shown as the default and SHALL be kept in the vault.

#### Scenario: Existing account
- **WHEN** an account from before this change is opened
- **THEN** "Makan" and "Transport" show fitting icons, different colors, and no vault write is sent

#### Scenario: Unknown icon from a newer version
- **WHEN** the vault holds an icon name this version does not have and the category is renamed
- **THEN** the default icon is shown and the stored icon name is unchanged after saving

### Requirement: Icons can be searched in Indonesian
The icon chooser SHALL offer about 80 icons in groups and a search over Indonesian words, ignoring case. Each icon SHALL have an Indonesian name for assistive technology. Icons SHALL come from the app itself, never from another server.

#### Scenario: Search
- **WHEN** "kopi" or "bensin" is typed
- **THEN** a cup or a fuel pump is among the results

#### Scenario: Nothing found
- **WHEN** a word without a match is typed
- **THEN** a gentle message is shown and the current choice stays

#### Scenario: No request leaves the app
- **WHEN** the chooser is opened and searched
- **THEN** no request contains the search text and none goes to another origin

### Requirement: Icon and color can be chosen
When adding or changing a category, the person SHALL be able to choose its icon and color, see the result at once, and save it with the name in one step. Both SHALL be operable by keyboard, and each color SHALL have a name.

#### Scenario: Change the look
- **WHEN** the person gives "Makan" the coffee icon and the color "Persik" and saves
- **THEN** Catat, Riwayat, and Ringkasan show the new look, also after signing in on another device

#### Scenario: Private
- **WHEN** an icon and a color are saved
- **THEN** no request body contains the icon name or the color name in readable form

### Requirement: The look never replaces the name
Wherever a category appears, its name SHALL be shown next to or below its icon, and the icon SHALL be hidden from assistive technology. Icons SHALL have a contrast of at least 3:1 against their background.

#### Scenario: Screen reader
- **WHEN** a screen reader reads a category button on Catat
- **THEN** it hears the name and the selected state once, and nothing about the icon

### Requirement: Icons load without slowing the start
Icon shapes SHALL NOT be part of the initial JavaScript. Until they are there, their space SHALL be reserved. If they cannot be loaded, the app SHALL stay fully usable with names and colors.

#### Scenario: Icon code fails to load
- **WHEN** the download of the icon shapes fails
- **THEN** an entry can still be recorded and no error screen appears
