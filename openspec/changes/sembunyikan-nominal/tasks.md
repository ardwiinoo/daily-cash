# Tasks

## 1. Hide amounts

- [x] 1.1 Setting on the device and `useMoney()`. Verify with unit tests: remembered, no storage, no flash, same mask for every size.
- [x] 1.2 Eye button in three headers; all amounts, swipe names, and charts use the hook. Verify with the source test and end to end: hide, show, reload, no request, no known digits in text or accessible names, edit sheet readable.
- [x] 1.3 Axe, 44 px, keyboard, and layout shift 0 while switching; pictures of the three screens while hidden.

## 2. Date chip

- [x] 2.1 `dateChip` and the chip with icon. Verify with unit tests and end to end at 360x740: one line, keys above "Simpan", calendar opens on the date, back to "Hari ini" after saving.

## 3. Bills

- [x] 3.1 New button names and the explaining sentence. Verify by adapting the existing end-to-end tests.
- [x] 3.2 Unpaid card on Ringkasan. Verify end to end: one unpaid, all paid, other month, expenses unchanged.

- [x] 3.3 Delete and undo in `subscriptions` (pure functions), in the sheet, and by swipe; new text at the limit. Verify with unit tests and end to end: payment and balance stay, undo with paid and skipped months, change from a second device kept, offline.
- [x] 3.4 Closed section "Sudah berakhir". Verify end to end, with axe.

- [x] 3.5 One question component used by entries (sheet and swipe), subscriptions, and recorded payments. Verify with component tests and end to end: cancel sends nothing, confirm deletes and offers undo, double Enter is safe, hidden amount not shown, axe; adapt the existing delete tests.

## 4. Icons

- [x] 4.1 Six icons with names and search words. Verify with unit tests: "ai", "chatgpt", default for "Langganan AI", shapes match their originals.

## 5. Closing

- [x] 5.1 All CI gates (lint, typecheck, tokens, contrast, secrets, pins, migrations, audit, unit, db, e2e with Jakarta and `TZ=UTC`, budget), local notes, push, and stop for the owner to review, merge, and verify.
