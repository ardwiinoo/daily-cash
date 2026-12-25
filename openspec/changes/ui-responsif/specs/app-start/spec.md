# Spec Delta

## ADDED Requirements

### Requirement: Unreadable data offers a way out
When the app cannot start because the data cannot be read with the key on this device, the screen SHALL offer "Keluar" besides "Coba lagi". If entries are still waiting to be sent, it SHALL first say that they would be lost and ask again. Signing out SHALL work as in Profil and SHALL NOT change data on the server.

#### Scenario: Sign out from the error screen
- **WHEN** the vault cannot be decrypted and the person taps "Keluar"
- **THEN** the session ends, the key is removed from the device, and the sign-in form opens

#### Scenario: Entries still waiting
- **WHEN** one entry is waiting to be sent and "Keluar" is tapped
- **THEN** a question says that it would be lost, and nothing is removed until it is confirmed
