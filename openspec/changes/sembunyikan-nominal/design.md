# Design

## Context

- Amounts are written in about 25 places in 8 components, each with its own small `rp` helper around `formatRupiah`. Charts receive ready texts.
- Catat already swaps "Tanggal lain" for the chosen date (`dayLabel`), but in the long form.
- Langganan already has "Bayar sesuai nominal", "Atur…", and "Lewati bulan ini". The tab badge counts bills that need attention. Ringkasan mentions waiting subscriptions only when a target is set.
- Initial JavaScript is 145.5 of 150 KiB.

## Decisions

1. **One hook writes amounts.** `useMoney()` returns the formatters `rp` and `signed`, which give the masked text while hidden. All display code on the three screens uses it. A source test fails when a screen formats an amount without it, so a new screen cannot leak by accident. Hiding by CSS blur was rejected: the digits stay in the page, for screen readers and for copying.
2. **Fixed mask.** Always five dots, no sign. The green and red of an entry stay, since they show the kind and not the amount. Counting animations are skipped while hidden.
3. **Where the choice lives.** `localStorage`, read synchronously before a screen body renders, so nothing flashes. Not in the vault: the choice belongs to the place where the device is used, would need a connection, and would cost a vault write on every tap. It stays after signing out, which is the safer side.
4. **Remembered, not always hidden.** Hiding on every start was considered. It protects someone who forgets, but costs a tap on every visit at home. Remembering gives the protection to everyone who hid once. Question for the owner below.
5. **Not on Catat and Profil.** They show no stored amounts. The warning about a target after saving is masked by the same hook if it contains an amount.
6. **Sheets show their amount.** They open only on purpose, and an amount must be readable to be changed.
7. **Short date.** A pure function `dateChip(date, today)` gives "Sab, 5 Des" or "30 Des 2025".
8. **Unpaid card on Ringkasan** uses the existing status groups and the entries that are already loaded; no new request. Catat gets no card, because it must fit one screen; the tab badge is visible there.
9. **Icons** come from the pinned `lucide-static` through the existing script. The previous version shows its default for a new name and keeps it stored.

10. **Delete a subscription** as one vault write that removes it and its skip keys. The status of a bill is derived from the entry id (subscription id and month), so restoring the same object under the same id brings the paid months back by itself. Undo adds it to the newest vault, so a change from another device is kept.
11. **Payments stay.** They are real money that left. Deleting them too was rejected, because it would silently raise the balance. A wrong payment can be removed in Riwayat.
12. **One question for every delete**, on the owner's request, and undo afterwards. A single component (a small sheet with a title, one sentence, "Hapus", "Tidak jadi") is opened by the shared delete functions, so no path can skip it. The focus starts on "Tidak jadi", so a double tap or double Enter never deletes. The swipe row of Riwayat is reused for subscriptions. Archiving a category and skipping a month delete nothing and do not ask.
13. **The message at the limit** says to delete unused ones, since ending does not free a place.

## Security impact

None on encryption or data shape. This is a curtain against looking over the shoulder, not a lock: whoever holds the unlocked device can tap the eye. The texts say "sembunyikan", never "aman" or "terkunci".

## Risks / Trade-offs

- [A place is forgotten and shows an amount] → the source test, plus an end-to-end test that looks for digits of known amounts in the text and the accessible names of the three screens.
- [Bar heights still show proportions] → accepted; without a scale they give no amount.
- [Someone thinks the money is gone] → the eye is crossed out and its name says "Tampilkan nominal".

## Open Questions

- Should amounts also be hidden on every start, whatever was chosen last? Proposed: no, the last choice is remembered.
