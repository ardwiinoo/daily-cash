## Why

On `/daftar` the person must write 12 words by hand before they can continue. Typing them into a notes app or password manager is error-prone and tedious on a phone. A copy button lets them save the phrase in a password manager, while the phrase stays the only key to the account, so copying has to be careful about the clipboard.

## What Changes

- The phrase step gets a "Salin frasa" button that copies the 12 words (space separated) to the clipboard.
- After copying, a gentle inline note says to keep the phrase in a password manager or on paper and to not leave it in the clipboard.
- The app tries to clear the clipboard about 60 seconds after copying, and when the person leaves the phrase step.
- If the browser has no clipboard access, the button says so gently and the paper path still works.
- The 3-word check step stays unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth`: adds a requirement for copying the recovery phrase (defined in the unarchived `auth-e2ee` change; this delta only adds).

## Impact

- `src/app/daftar/SignUpFlow.tsx`, a small client helper, unit and e2e tests. No server, API, database, or data shape change; the phrase still never leaves the browser except through the clipboard the person asked for.
- Security note (owner chose this option): the clipboard can be read by other apps or clipboard history, so the copy is opt-in, warned, and cleared on a best-effort basis.
