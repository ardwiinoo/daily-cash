# Proposal

## Why

People open the app in public: on a train, at a counter, next to a colleague. Ringkasan, Riwayat, and Langganan then show every amount at once. There is no quick way to hide them.

Four smaller things came up at the same time:

- On Catat the chip "Tanggal lain" does show the chosen date, but as "Sabtu, 5 Des 2026". At 360 px this wraps to a new line and pushes the last row of number keys behind "Simpan".
- Paying a subscription exists in Langganan, but the button says "Bayar sesuai nominal", which sounds like a real payment, and no other screen leads there.
- There is no icon for AI subscriptions.
- A subscription can only be ended, never deleted. A mistyped one stays in the list forever, and ended ones still count toward the limit of 60, although the message there advises to end some.

## What Changes

- **Hide amounts.** An eye button in the header of Ringkasan, Riwayat, and Langganan replaces every amount with "Rp •••••". The choice is remembered on this device, so an app that was closed hidden opens hidden.
- **Chosen date in short form.** The chip shows for example "Sab, 5 Des" with a calendar icon and stays on one line. Tapping it again opens the calendar on that date.
- **Clear way to mark a bill as paid.** The main button becomes "Tandai sudah dibayar", and "Atur…" becomes "Ubah nominal atau tanggal". In the current month Ringkasan shows how many bills are not paid yet, with a link to Langganan.
- **Subscriptions can be deleted.** "Hapus" is in the subscription's sheet and behind a swipe, with "Urungkan". Payments already recorded stay in Riwayat. Ended subscriptions move to a closed section "Sudah berakhir".
- **Every delete asks first.** Deleting an entry, a subscription, or a recorded payment opens a small question that names what will be deleted. "Urungkan" stays as a second safety net.
- **Icons for AI and digital tools.** Six new icons that can be found with "ai", "chatgpt", and similar words. A category named "AI" gets the robot icon by itself.

Out of scope: a PIN or fingerprint lock; hiding notes and category names; hiding automatically after some time; an own icon per subscription; real payments or connections to a bank; deleting the recorded payments together with a subscription; changes to what the server stores.

Prerequisite: `ui-responsif` (merged and deployed).

## Capabilities

### New Capabilities

- `amount-privacy`: hiding and showing amounts on this device.
- `delete-confirmation`: the question before anything is deleted.

### Modified Capabilities

- `history`: "Hapus" after a swipe asks before it deletes.
- `entries`: the chosen date on Catat is short and stays on one line.
- `subscriptions`: wording of the pay actions, unpaid bills on Ringkasan, deleting, and a section for ended ones.
- `category-look`: icons for AI and digital tools.

## Impact

- Client only: screen headers, every place that writes an amount, charts, the icon list, and tests.
- One non-secret setting (hidden: yes or no) in the browser's local storage. No change to the vault, API, database, or encryption.
