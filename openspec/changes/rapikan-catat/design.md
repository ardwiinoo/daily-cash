# Design

## Context

`CatatBody.tsx` shows eight category tiles (seven plus "Semua" or "Kelola"), three date chips, and an always open note field. "Semua" opens the sheet "Pilih kategori"; "Tanggal lain" opens a sheet with the calendar. `Catat fits one phone screen` guarantees 360x740 only. In a 320x640 screenshot of `pindai-struk`, the pad ends about 75 px below the top edge of "Simpan".

## Goals / Non-Goals

**Goals:** fewer things to look at before the pad, the common entry (amount, frequent category, save) as fast as today, nothing chosen is ever hidden.

**Non-Goals:** new data, new saved preferences, a new visual style.

## Layout

```
Keluar  Masuk            Pindai
                      Rp 45.000
Makan  Transport  Belanja  Semua
Hari ini v      + Tambah catatan
1 2 3 / 4 5 6 / 7 8 9 / 000 0 <
            Simpan
```

## Decisions

1. **Unfold in place, below the row.** The amount and "Simpan" keep their places and the pad moves down while a part is open. Alternative: a sheet, as today. It covers the amount and adds an opening and closing step. The calendar stays a sheet, because it is too tall to unfold.
2. **One state for all parts**: `open: null | "cat" | "date" | "note"`. Opening one closes the other.
3. **The first three categories in the person's own order.** Alternative: the three most used. It needs decrypted history before the row can be drawn, and buttons would swap places over time. If the selected category is not among the three, it takes the third place, as the seventh does today.
4. **"Semua" is always the fourth tile.** Unfolded it becomes "Tutup", the other categories follow in the same grid, and "Kelola kategori" is the last button. The first three do not move. The sheet "Pilih kategori" is removed.
5. **The folded date button** shows "Hari ini", "Kemarin", or the short date, with a calendar icon. It uses the selected chip style for any day but today.
6. **The folded note button** shows "Tambah catatan", or the note cut off with an ellipsis. Unfolding focuses the field. The note folds with Enter or by tapping the button again; it is never cleared by folding.
7. **Accessibility**: each toggle has `aria-expanded` and `aria-controls`. After a choice, focus returns to the toggle. Unfolding uses the existing motion tokens and is still under reduced motion.
8. **Skeleton**: `CatatSkeleton` gets the same folded rows, so nothing jumps when the form appears.

## Risks / Trade-offs

- "Kemarin" costs one more tap. → Accepted; it stays on the same screen.
- The pad moves while a part is open, so a quick tap could hit the wrong key. → A choice folds the part at once, and digits stay visible in the amount.
- Many end-to-end tests use the old rows. → The shared helper `record` learns to unfold; tests keep checking behavior.

## Migration Plan

Client only. No database, API, or vault change. Rollback is a redeploy of the previous image.

## Open Questions

None.
