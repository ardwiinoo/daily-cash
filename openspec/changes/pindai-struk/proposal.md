# Proposal

## Why

Typing a receipt by hand is the slowest part of recording an expense. Reading a photo of the receipt can fill in the amount, date, and shop, and the user only checks and saves. The Catat screen is already full on a small phone, so the new entry point must not add height or steps to manual recording.

## What Changes

- A small "Pindai" button (icon and one word) sits at the right end of the existing Keluar/Masuk row on Catat. It adds no row and no height. Everything else (explanation, remaining quota, photo choice, progress, result) lives in one lazily loaded sheet.
- First use shows an honest explanation and asks for consent. Consent is stored in the encrypted vault and can be withdrawn in Profil.
- The photo is shrunk and re-encoded on the device, sent once to our server, read by an external AI service, and the answer fills the sheet "Periksa hasil pindai". Nothing is recorded until the user taps "Simpan"; saving uses the existing encrypted entry flow.
- New API: `POST /api/scan` and `GET /api/scan/quota`.
- An ordered chain of AI models from configuration (`SCAN_CHAIN`), with fallback, time limits, and per-model rest after failures. Two providers: OpenCode and kenari.id.
- Quota in Postgres: 25 scans per day for everyone together and 3 per user per day, reset at midnight Asia/Jakarta.
- `SCAN_ENABLED` is off by default. Without it, or without provider keys, the app behaves exactly as today.
- An owner script, `npm run scan:try -- <file>`.
- **Deliberate exception to end-to-end encryption**: while a scan is running, our server and the AI service see the receipt in readable form. Neither the image nor its text is ever stored or logged by us. AGENTS.md and the project context are updated to name this single exception.

## Capabilities

### New Capabilities
- `receipt-scan`: scanning a receipt from Catat: consent, photo preparation, the scan request, the provider chain, handling of untrusted answers, the review sheet, and the rule that receipts are never stored.
- `scan-quota`: the shared and per-user daily scan limits, how they are counted, given back, shown, and cleaned up.

### Modified Capabilities
- `platform`: the per-user scan counter joins the list of tables protected by RLS.
- `auth`: Profil gains the scan consent switch and an honest note about scanning.

## Out of scope

- OCR on the device, scanning PDFs or several receipts at once, and line items.
- Scanning while offline or queueing a scan for later.
- Keeping receipt photos as attachments.
- Income receipts: a scan always proposes an expense (the type can be changed before saving).
- Limits on spending at the providers; the owner sets those with the provider.

## Prerequisites

`auth-e2ee`, `catat-riwayat`, `ui-responsif`, and `sembunyikan-nominal`, all merged.

## Impact

- Database: one additive migration (two counter tables, three functions). Backward compatible.
- Server: two routes, a provider module, new environment variables (`SCAN_ENABLED`, `SCAN_DAILY_CAP`, `SCAN_USER_DAILY_CAP`, `SCAN_CHAIN`, `OPENCODE_API_KEY`, `KENARI_API_KEY`, and optional base URLs), first outbound calls other than Web Push.
- Client: one small button in Catat, one lazy sheet, one lazy card in Profil. No new dependency.
- Owner: secrets in Infisical and the request body limit in Caddy for this site.
