# Spec Delta

## Purpose

Defines the short guide that shows a new person how Kas Harian works, when it appears, and how the app remembers privately that it was seen.

## ADDED Requirements

### Requirement: The guide appears once
The app SHALL open the guide by itself on Catat, once its form is ready, for an account that has not yet closed the guide. After the person closes it in any way, it SHALL NOT open by itself again for that account, on any device.

#### Scenario: New account
- **WHEN** a person signs up and the Catat form becomes ready
- **THEN** the guide opens at step 1 of 4

#### Scenario: Not again
- **WHEN** the person has closed the guide and reloads, or signs in on a second device
- **THEN** the guide does not open by itself

#### Scenario: Account from before this release
- **WHEN** a person whose account existed before the guide opens Catat for the first time with this release
- **THEN** the guide opens once

#### Scenario: Interrupted
- **WHEN** the app is closed while the guide is at step 2
- **THEN** the guide opens again at step 1 the next time

#### Scenario: Other screens
- **WHEN** a person who has not closed the guide opens `/riwayat` directly
- **THEN** the guide does not open there

#### Scenario: After deleting all data
- **WHEN** a person who has closed the guide deletes all data but keeps the account
- **THEN** the guide does not open by itself again

### Requirement: The guide can be left at any time
Every step SHALL offer a way out: the button "Lewati" on steps 1 to 3, the button "Mulai mencatat" on step 4, and the Esc key on every step. Steps 2 to 4 SHALL also offer "Kembali". Leaving SHALL return to Catat with its form intact.

#### Scenario: Skip at the first step
- **WHEN** the person taps "Lewati" on step 1
- **THEN** the guide closes and the number pad is usable

#### Scenario: Through to the end
- **WHEN** the person taps "Lanjut" three times and then "Mulai mencatat"
- **THEN** the guide closes and the number pad is usable

### Requirement: Four steps explain the essentials
The guide SHALL have exactly 4 steps, each with a drawing, a title, and at most 40 words of gentle Indonesian text: recording an expense; subscriptions, which reduce the balance only once marked as paid; the target and the daily allowance; and the recovery phrase. The current step SHALL be stated in text as well as visually.

#### Scenario: Contents
- **WHEN** the person goes through the guide
- **THEN** the titles are "Catat dalam beberapa ketukan", "Langganan tidak langsung memotong", "Target dan jatah harian", and "Jaga frasamu", in this order, with "Langkah 1 dari 4" to "Langkah 4 dari 4"

#### Scenario: The phrase step is honest
- **WHEN** step 4 is shown
- **THEN** it says that nobody can restore the data if the phrase is lost, and it neither shows nor asks for the phrase

#### Scenario: Installing
- **WHEN** step 4 is shown in a browser tab
- **THEN** it says how to add the app to the home screen on Android and on iPhone

#### Scenario: Already installed
- **WHEN** step 4 is shown while the app runs from the home screen
- **THEN** the installation hint is absent

### Requirement: The guide can be opened again
Profil SHALL offer the button "Lihat panduan", which opens the guide at step 1. It SHALL work offline once the guide has been loaded, and SHALL say gently when it could not be loaded.

#### Scenario: From Profil
- **WHEN** a person who already closed the guide taps "Lihat panduan"
- **THEN** the guide opens at step 1, and closing it returns focus to that button

### Requirement: The seen state is private
That the guide was seen SHALL be stored inside the encrypted vault. The server SHALL NOT receive it in readable form, in any request, header, or log.

#### Scenario: Nothing readable on the server
- **WHEN** a person closes the guide and the vault has been written
- **THEN** no request body and no database column contains a readable marker of the guide

#### Scenario: Other settings are kept
- **WHEN** the guide is closed while another device has just changed the categories
- **THEN** the vault holds both the changed categories and the seen state

### Requirement: The seen state survives being offline
When the vault cannot be written, the app SHALL remember on the device that the guide was closed and SHALL write it to the vault when a connection is available again. The device marker SHALL be removed together with the account's other local data.

#### Scenario: Closed offline
- **WHEN** the person closes the guide while offline and later reloads online
- **THEN** the guide does not open, and the vault then holds the seen state

#### Scenario: Another account on the same device
- **WHEN** one account closed the guide, signed out, and a new account signs up on the same device
- **THEN** the guide opens for the new account

### Requirement: The guide is accessible
The guide SHALL be a modal dialog that keeps focus inside, moves focus to the title of each new step, and hides its drawings from assistive technology. Every step SHALL pass axe at WCAG A/AA, with touch targets of at least 44 by 44 CSS pixels.

#### Scenario: Keyboard only
- **WHEN** a person goes through all steps with Tab and Enter
- **THEN** focus never leaves the dialog, and each new title is announced

#### Scenario: Axe on each step
- **WHEN** axe runs on each of the 4 steps
- **THEN** there are no violations
