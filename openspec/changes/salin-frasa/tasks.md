## 1. Implementation

- [ ] 1.1 `src/lib/client/clipboard.ts` with `copyText` and `clearClipboard` (boolean results, no throwing).
- [ ] 1.2 `SignUpFlow` phrase step: "Salin frasa" button, inline `role="status"` note, 60 s timer in a ref, clear on leaving the step and on unmount; gentle failure message.

## 2. Tests (names mention "Copying the recovery phrase")

- [ ] 2.1 unit: copy writes the 12 words joined by single spaces; nothing is written without a tap; fake timers show the clear at 60 s; leaving the step clears; rejected or missing clipboard shows the gentle message.
- [ ] 2.2 e2e: copy on the phrase step (grant clipboard permission), clipboard text equals the shown words, no request or storage carries the phrase because of the copy; axe passes on the phrase step.

## 3. Closing

- [ ] 3.1 Run all gates (lint, typecheck, tokens, contrast, scan:secrets, check:pins, check:migrations, audit:high, unit, db, e2e Jakarta and UTC, budget); push the branch; report; stop for the owner to merge.
