## Purpose

Defines how the signed-in app opens on a device: what it needs, how long it may take, and what the person sees when something is missing or fails.

## ADDED Requirements

### Requirement: Loading never hangs
The app SHALL never remain on the loading screen for more than 20 seconds without showing an error and a retry action. Each network request made during app start SHALL be given up after 10 seconds, and each access to on-device storage after 5 seconds. The error screen SHALL state in gentle Indonesian what could not be done and SHALL offer the button "Coba lagi", which starts over.

#### Scenario: Server never answers
- **WHEN** the vault request gets no answer and the device has no vault copy
- **THEN** within 20 seconds the error screen with "Coba lagi" is shown

#### Scenario: Retry succeeds
- **WHEN** the error screen is shown, the server answers again, and the person taps "Coba lagi"
- **THEN** the Catat form appears

#### Scenario: Slow server with a device copy
- **WHEN** the vault request gets no answer within 10 seconds and the device holds a vault copy
- **THEN** the app opens from the copy, as it does offline

#### Scenario: Any start step throws
- **WHEN** loading the code, reading the key, asking for the session, opening the queue, or opening the vault throws or never finishes
- **THEN** the error screen with "Coba lagi" is shown

#### Scenario: App code does not run
- **WHEN** the page arrives but its scripts never run
- **THEN** within 20 seconds a "Coba lagi" link becomes visible without needing scripts

### Requirement: Start failures reveal nothing private
The error screen SHALL name only the failed step, using one of a fixed set of short codes. It SHALL NOT show, log, or send the original error text, record contents, the recovery phrase, key material, or identifiers.

#### Scenario: Error text stays hidden
- **WHEN** a start step throws an error whose message contains `RAHASIA-uji`
- **THEN** neither the screen nor the console contains `RAHASIA-uji`

### Requirement: New account opens to a working form
After sign-up, after sign-in, and when a signed-in person opens `/masuk` or `/daftar`, the app SHALL open Catat (`/`) with the entry form ready. An account without a vault SHALL get the default vault during app start.

#### Scenario: From invite to first form
- **WHEN** a person signs up with a valid invite and completes the phrase check
- **THEN** the address is `/`, the number pad is visible, and the vault exists on the server at version 1

#### Scenario: Sign-in on another device
- **WHEN** the same person signs in with the phrase in a clean browser profile
- **THEN** the address is `/` and the number pad is visible

### Requirement: Leftovers of earlier versions do not block the app
Device storage written by app v2 SHALL NOT prevent the app from opening. The app SHALL NOT delete or change a v2 queue. Pending operations saved by an earlier v3 release SHALL be kept and sent for the account that owns them.

#### Scenario: v2 queue on the device
- **WHEN** the device has a `kas-queue` database at version 1 with only the store `ops` keyed by `entryId`, and the person signs in
- **THEN** the Catat form appears and the v2 database still holds its records

#### Scenario: Pending v3 entry survives the update
- **WHEN** the device has one unsent entry saved by the earlier v3 release and the person opens the new release online
- **THEN** the entry is sent to the server exactly once and appears in Riwayat

### Requirement: Session without a key returns to sign-in
When the server session is valid but the device has no encryption key, the app SHALL end that session and show the sign-in form with the text "Kunci di perangkat ini tidak ada. Masuk lagi dengan frasamu ya." It SHALL NOT redirect repeatedly. When the session cannot be ended because the server cannot be reached, the error screen SHALL be shown. A failure to read the key storage SHALL NOT be treated as a missing key and SHALL NOT end the session.

#### Scenario: Key was removed
- **WHEN** a signed-in person whose key was removed from the device opens `/`
- **THEN** the sign-in form with that text is shown after at most 3 page navigations, and signing in with the phrase opens Catat

#### Scenario: Signed out while offline
- **WHEN** the person signs out while the server cannot be reached and later opens the app online
- **THEN** the sign-in form is shown and usable

#### Scenario: Key storage cannot be read
- **WHEN** reading the key storage fails
- **THEN** the error screen with "Coba lagi" is shown and the session is still valid

### Requirement: Failure to store the key is reported
When the server accepts sign-up or sign-in but the key cannot be stored on the device, the screen SHALL say so gently and SHALL become usable again. After sign-up the text SHALL make clear that the account already exists and is opened with the phrase just saved, not with a new invite.

#### Scenario: Storage refuses the key after sign-up
- **WHEN** sign-up is accepted and storing the key fails
- **THEN** a message says the account exists and links to `/masuk`, and no button stays busy

#### Scenario: Storage refuses the key at sign-in
- **WHEN** sign-in is accepted and storing the key fails
- **THEN** a message says the key could not be stored on this device and the "Masuk" button is enabled again
