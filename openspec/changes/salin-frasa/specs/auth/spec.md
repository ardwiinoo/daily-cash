## ADDED Requirements

### Requirement: Copying the recovery phrase
The phrase step of sign-up SHALL offer a "Salin frasa" button that writes the 12 words, separated by single spaces, to the clipboard through the browser clipboard API. The phrase SHALL NOT be copied automatically, SHALL NOT be sent to the server, and SHALL NOT be written to storage. After copying, the screen SHALL show a gentle note to keep the phrase in a password manager or on paper. The app SHALL try to clear the clipboard 60 seconds after copying and when the person leaves the phrase step. When the clipboard API is unavailable or refuses, the screen SHALL say so gently and the paper path SHALL keep working.

#### Scenario: Copy puts the 12 words on the clipboard
- **WHEN** the person taps "Salin frasa" on the phrase step
- **THEN** the clipboard receives the 12 words separated by single spaces and a confirmation note appears

#### Scenario: Nothing is copied by itself
- **WHEN** the phrase step is shown and the person does nothing
- **THEN** the clipboard is never written

#### Scenario: Clipboard is cleared after a while
- **WHEN** 60 seconds pass after a copy while the phrase step is still shown
- **THEN** the app writes an empty string to the clipboard

#### Scenario: Clipboard is cleared when leaving the phrase step
- **WHEN** the person taps "Sudah kutulis" after copying
- **THEN** the app writes an empty string to the clipboard

#### Scenario: Clipboard unavailable
- **WHEN** the clipboard API is missing or rejects the write
- **THEN** a gentle Indonesian message says copying is not available here and the words can be written on paper, with no error screen

#### Scenario: Phrase never leaves the page
- **WHEN** the person copies the phrase
- **THEN** no network request carries the phrase and nothing is stored in localStorage, sessionStorage, or IndexedDB because of the copy
