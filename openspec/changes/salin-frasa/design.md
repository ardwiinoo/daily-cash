## Context

`SignUpFlow` generates the phrase in the browser (`generatePhrase`) and shows it once; the check step asks for 3 words. The sign-up page has no toast provider, so feedback is inline text with `role="status"`.

## Decisions

1. **Opt-in button, no auto copy.** The clipboard is shared with other apps and history; only an explicit tap writes it.
2. **`navigator.clipboard.writeText` only.** No `execCommand` fallback: if unavailable, show the gentle message. This keeps one code path and no hidden textarea holding the phrase.
3. **Best-effort clearing.** `writeText("")` after 60 s via a timer held in a ref, and when the step changes or the component unmounts. This can overwrite something the person copied in the meantime; accepted, and the note says the clipboard is cleared. Reading the clipboard to compare is avoided because it needs an extra permission.
4. **Words only.** The copied text is the words joined by one space, no numbering, so a password manager or the sign-in field accepts it as is.
5. **Strings:** button "Salin frasa"; success "Frasa disalin. Simpan di pengelola kata sandi atau di kertas. Salinan di clipboard dihapus otomatis sebentar lagi."; failure "Menyalin belum bisa di sini. Tulis saja di kertas ya."
6. Helper `copyPhrase(text)` and `clearClipboard()` in `src/lib/client/clipboard.ts` returning a boolean, so tests can mock the clipboard.

## Risks

- Clipboard history on some keyboards or OS features keeps copies we cannot clear. The warning text and the paper option remain.
