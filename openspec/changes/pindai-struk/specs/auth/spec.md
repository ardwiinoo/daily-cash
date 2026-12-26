# Spec Delta

## MODIFIED Requirements

### Requirement: Account screens in Indonesian
The app SHALL provide screens, with Indonesian gentle text, for sign-up with an invite, showing the phrase once with a re-entry check of 3 randomly chosen word positions before the account is created, sign-in with the phrase, and a Profile with active devices, sign-out, sign-out-everywhere, delete data, and delete account. The Profile SHALL state plainly that entries are encrypted on the device, and that losing the phrase means the data cannot be recovered by anyone. When receipt scanning is enabled, the Profile SHALL also offer the switch "Izinkan pindai struk" and state plainly that a scanned receipt is the one exception: it is readable to our server and to an external AI service while it is being read, and is not stored by our server.

#### Scenario: Phrase check gates account creation
- **WHEN** the user enters a wrong word in the re-entry check
- **THEN** no sign-up request is sent and the user can try again or view the phrase again

#### Scenario: Sign-up then sign-in on a new device
- **WHEN** a user signs up, signs out, and signs in again with the same phrase in a fresh browser context
- **THEN** the sign-in succeeds and previously saved data can be read

#### Scenario: Honest limits are shown
- **WHEN** the Profile screen is open
- **THEN** it contains the notice that entries are encrypted on the device and the notice that a lost phrase means lost data, and no sentence about the server owner

#### Scenario: Scanning is named as the exception
- **WHEN** the Profile screen is open with receipt scanning enabled, and then with it disabled
- **THEN** the note about scanned receipts and the switch "Izinkan pindai struk" are present in the first case and absent in the second

#### Scenario: Wrong phrase message
- **WHEN** sign-in fails
- **THEN** the message is gentle and says only that the phrase did not match, without saying whether the account exists

#### Scenario: Accessible
- **WHEN** axe runs on the sign-up, phrase, sign-in, and Profile screens in every state
- **THEN** there are no WCAG A or AA violations
