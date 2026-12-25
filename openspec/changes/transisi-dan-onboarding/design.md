# Design

## Context

See proposal.md for motivation. What shapes the approach:

- `Gate` in `AppShell` replaces every screen with one text line until `AppProvider` is ready. The provider needs the key from the device, so real content can never be rendered by the server. The frame and the skeleton can.
- After the gate opens, Riwayat, Ringkasan, Langganan, and Profil render first and fetch afterwards, so they start nearly empty and then grow. Their requests have no time limit.
- All routes render per request because of the CSP nonce. Next prefetches a dynamic route only when it has a `loading.tsx`; there is none, so a tab tap waits for a server round trip.
- Initial JavaScript in KiB, limit 150: `/` 149.4, `/riwayat` 149.6, `/profil` 147.8, `/langganan` and `/ringkasan` 144.3. The last two are lower because their bodies load on demand.
- `vault.prefs` exists, is always written as `{}`, and unknown content in it is preserved by every release so far.

## Goals / Non-Goals

**Goals:** one skeleton per screen used for every way of getting there; motion in CSS only; no growth of initial JavaScript.

**Non-Goals:** making the start itself faster; animating the way out of a screen; a general onboarding framework.

## Decisions

1. **Skeletons are server components passed to the client as finished markup.** Each page renders `<Screen skeleton={<RiwayatSkeleton />} />`. `Screen` shows the skeleton while the provider is starting or the body chunk is loading, the existing error screen when the start is stuck, and the body otherwise. Skeletons therefore cost HTML and CSS, not initial JavaScript, and are visible before scripts run. Titles are real text in the skeleton. Catat's greeting depends on the local hour and the name, so it gets a placeholder of the same height.
   - Rejected: a client-side skeleton switch in `Gate`. It adds JavaScript to every route and has to guess the screen from the address.

2. **Bodies of Catat and Riwayat load on demand**, as Ringkasan and Langganan already do. The request for the chunk starts together with the app start, not after it, so the two waits overlap. This makes the room needed for `Screen`.

3. **`loading.tsx` per screen, reusing the same skeleton.** Next then prefetches it for the visible tabs and shows it at once on tap. Catat moves into a route group (`(app)/(catat)/`), because a `loading.tsx` directly in `(app)` would wrap all sibling screens and flash Catat's skeleton for them. The session check stays in the layout above the boundary, so a signed-out visitor still gets a real redirect. Prefetched skeletons live in memory only; nothing enters Cache Storage.

4. **CSS animations, no View Transitions.** The body has a mount animation (opacity and a slide of one spacing step, no `forwards` fill, so no transform remains). Lists set the delay through six `:nth-child` rules. It plays on mount only, so later data changes do not repeat it.
   - Rejected: React `<ViewTransition>`, available in this Next version without configuration. Its guide states that the transition overlay swallows taps, that named elements such as a tab bar cannot be tapped while it runs, that browser Back does not animate, and that Safari may differ. The skeleton swap is ordinary state and would need CSS anyway.
   - Rejected: animating the old screen out. It delays the new one, and tab changes should feel immediate.

5. **Two-stage loading on data screens.** The body renders its real controls at once and keeps placeholder rows of the same size in the data region until the first load finishes. A change of month keeps the old figures until the new ones arrive, as today. The profile's device list and reminder card reserve their space the same way.

6. **Time limit for screen reads.** The start's 10 s request limit is moved to a shared helper and used for the reads that fill a screen. A timed-out read becomes the existing "failed" state, which gains "Coba lagi". Writes and the queue replay keep their current behavior: giving up on a write that may have arrived is a different question.

7. **Seen state: `prefs.guideSeen: true` in the vault.** Missing means not seen. The write goes through the existing read-apply-write with conflict retry. When it fails, a marker is kept in the `meta` store of `kas-outbox`, next to the queue owner, and the write is tried again at the next start or reconnection. That store is already emptied on sign-out and when another account takes over the device. "Hapus semua data" writes the fresh vault with the flag set.
   - Rejected: marking only accounts created by this release as needing the guide. It needs a new field in the default vault, and existing accounts could hardly be used before the last fix, so their owners benefit too.
   - Rejected: `localStorage`. It is not cleared with the account's other data.

8. **The guide is the existing Sheet, loaded on demand** and opened by the Catat body. Its drawings are inline SVG using palette tokens. The installation hint is plain text for Android ("menu ⋮, lalu Instal aplikasi atau Tambahkan ke layar utama") and iPhone ("tombol Bagikan, lalu Tambah ke Layar Utama"), hidden when `display-mode: standalone` matches. No browser detection and no install prompt event, which iPhone does not support.
   - If the guide's chunk cannot be loaded, the automatic opening is skipped silently and tried again next time.

9. **Catat's invitation sits below "Simpan".** Whether the month is empty is known only after a request. Anything inserted above the form would push the number pad while someone is typing. The request is made after the form is ready and reuses the month loader.

10. **New tokens:** `--motion-stagger` (40 ms), `--motion-slide` (8 px), `--motion-pulse` (1200 ms), and skeleton sizes. Under reduced motion the durations are 0 and the animations are `none`. The scanner additionally rejects literal `ms` and `s` durations outside `tokens.css`; the 18 s rescue rule gets a `token-ok` comment.

11. **The rescue link stays.** The scriptless "Coba lagi" that appears at 18 s moves from the gate into the skeleton wrapper, so the guarantee "Loading never hangs" is unchanged.

12. **Category breakdown: ring above, rows below.** Next to the ring, a phone leaves about 140 px for a name, an amount, and a share, so names broke into single letters. Rows below the ring use the full width at every size. The ring becomes slightly thinner so the total fits inside. Chart animation stays in `grafik-beranimasi`.

## Security impact

- Data shape: one optional boolean inside the encrypted vault. Older releases keep it untouched. The server sees one more vault write and a blob that is a few bytes longer; it cannot read why.
- The device marker is a boolean without identifier, stored where the queue owner already is.
- Skeletons are rendered on the server without any user data. The session check is unchanged and stays ahead of any output.
- No CSP change: animations are in stylesheets, and there are no inline styles.

## Risks / Trade-offs

- [Loading Catat on demand could delay the form] → start both downloads together; measure the time until the number pad is usable before and after under the phone profile, and report both numbers. If it is more than 10% slower, keep Catat in the initial code and find the room elsewhere.
- [A fade starting at opacity 0 can hide the real content from the LCP measurement] → report the time until content is usable next to LCP, so a better LCP is not mistaken for a faster app.
- [A skeleton that differs from its screen causes jumps] → compare positions in end-to-end tests with an empty and a filled account.
- [Every end-to-end test meets the guide after sign-up] → the shared sign-up helper closes it through the screen; the guide's own tests do not use that shortcut.
- [Two sheets at once] → the guide opens by itself only when no other sheet is open.

## Migration Plan

Plain deploy. On rollback, older releases ignore and keep `prefs.guideSeen`, and the extra marker in `kas-outbox` is not read.
