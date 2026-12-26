# Design

## Context

- The server stores only ciphertext. No route has ever received readable content; this change adds the first one, on purpose and only in memory.
- API handlers are pure `Request -> Response` functions with injected `Deps`; `handle()` adds the origin check, a generic 500, and one log line. `readJson` caps bodies at 100 KiB and is not used here.
- Cross-user access goes through `SECURITY DEFINER` functions owned by the migration role, with owner-only policies because every table uses `FORCE` RLS (pattern of the reminder migration: time comes in as `p_now`).
- `vault.prefs` is a free-form record; unknown fields survive old clients.
- Catat at 320 to 360 px is full: greeting, type chips, amount, 8 tiles, date chips, note, numpad, "Simpan". The type row has free space on its right.

### What was verified about the providers (26 December 2026)

Public documents, public model lists, and one request without a key were checked. **No request with a key has been made**, because no test keys exist on this machine; reading quality and speed are therefore unknown.

| | OpenCode | kenari.id |
|---|---|---|
| API | `https://opencode.ai/inference/openai/v1/chat/completions`; list at `https://opencode.ai/inference/v1/models` | `https://kenari.id/v1/chat/completions`; list at `https://kenari.id/v1/models` |
| Free models from our own app | **No.** Docs: "Free-tier chat models require OpenCode; use paid models or Go from other clients." A request without a key got 429 `FreeUsageLimitError`: "Free models work in OpenCode". | Yes, for any account, with limits |
| Models that accept images (chat completions) | Free but not for us: `mimo-v2.6-flash-free`, `deepseek-v4.1-flash-free`, `hy4-flash-free`. Paid and cheap: `deepseek-v4.1-flash` ($0.12 in, $0.48 out per 1M tokens), `qwen3.8-omni-flash` ($0.113, $0.382) | Free: `glm-4-6v-flash:free`, `nemotron-3-5-super-vl:free`, `nemotron-3-nano-omni-30b-a3b-reasoning:free` |
| Free limits | Not published | New account 5 per minute and 50 per day; after Rp 10.000 of top-ups 10 per minute and 1,000 per day; daily reset 00:00 UTC (`/api/public/pricing`). Best effort, no guarantee |
| Data policy | Docs, Privacy: providers "follow a zero-retention policy and do not use your data for model training", with listed exceptions. The two paid models above are not among the exceptions | Policy: `/v1` prompts and responses are not stored by kenari, except a short encrypted excerpt for up to 30 days when certain moderating providers decline a request. Content is forwarded to the model provider "under their own privacy policies" |
| Data policy of the free image models | Not relevant, not usable | **Not stated by kenari per model.** For NVIDIA's free Nemotron endpoints OpenCode's docs quote: "do not submit personal or confidential data", with use logged to improve products. Whether kenari uses the same endpoint is not stated |

Sources: opencode.ai/docs/zen, opencode.ai/legal/terms-of-service, kenari.id/en/docs (free-models, rate-limits, vision, structured-output), kenari.id/en/privacy.

## Goals / Non-Goals

**Goals:** a faster way to record a receipt; honest consent; nothing stored; predictable cost and waiting time; providers replaceable by configuration alone.

**Non-Goals:** perfect reading, line items, offline scanning, guaranteeing what an external service does with a photo.

## Decisions

### 1. Placement: a compact button in the type row
"Pindai" with a camera icon, right-aligned in the Keluar/Masuk row. It is next to the amount it fills, uses empty space, and leaves the numpad in thumb reach. Everything else moves into one sheet with the steps consent, choose, reading, review, problem.
- Rejected: a full-width button or card (pushes "Simpan" down on every visit); a floating button (covers the numpad); a fifth tab (tabs are places, not actions); inside the numpad (easy to hit by mistake); a quota badge on Catat (a request on every visit and a number most visits do not need).
- The owner's brief says that an exhausted quota disables "the button". That applies to the photo buttons in the sheet, because Catat does not fetch the quota.
- `enabled` reaches the client from the server layout through `AppShell`, so the button is in the skeleton's place from the start and nothing shifts. The skeleton gets the same shape.

### 2. Two file inputs
`capture="environment"` makes many Android browsers open the camera directly without offering the gallery. So "Ambil foto" has `capture` and "Pilih foto" does not. `FileButton` gains an optional `capture` and `disabled`.

### 3. Photo preparation
`createImageBitmap` (applies orientation) to canvas at most 1280 px, `toBlob("image/jpeg", 0.85)`, then lower quality in steps (0.7, 0.55), then a smaller side, until at most 1,572,864 bytes. Redrawing drops EXIF. The body is sent raw as `image/jpeg`, not base64 JSON: a third smaller and simple to limit.

### 4. Consent
`prefs.scan = { v: 1, at: <iso> }`. The version is compared with a constant, so a changed explanation asks again. Withdrawing removes the key. The server cannot check consent, because it cannot read the vault; it is enforced by our client. Adding a readable consent flag on the server was rejected as extra metadata with no protection for the user.

Text of the explanation:
> Foto struk akan keluar dari perangkatmu. Foto dikirim lewat server Kas Harian ke layanan AI pihak ketiga untuk dibaca, jadi selama proses itu isinya tidak terenkripsi.
> Server kami tidak menyimpan foto maupun isinya. Layanan AI punya aturan sendiri dan mungkin menyimpan atau memakai foto itu. Sebaiknya jangan pindai struk yang memuat data pribadi.
> Catatan yang kamu simpan tetap terenkripsi seperti biasa.

### 5. Order of checks in `POST /api/scan`
Origin, session, enabled, 10 per hour per user (memory), size while streaming, magic bytes, free slot (4 at once; the container has about 320 MB), at least one model available, **take quota**, chain, refund if every attempt failed. Quota is taken last so refusals never cost anything. `take` and `refund` are separate short transactions; no connection is held while waiting for a provider. If the process dies in between, one scan is lost for that day, which is acceptable.

Because failures are refunded, the hourly limit is what stops someone from sending unreadable files forever.

### 6. Provider module (`src/lib/server/scan/`)
- `chain.ts` (parse `SCAN_CHAIN`), `reader.ts` (`ReceiptReader` and one OpenAI-compatible implementation), `providers.ts` (two entries: base URL, list URL, how to read image support), `rest.ts` (rest times and the kenari rate), `run.ts` (the loop with injected clock and fetch).
- One adapter with two configurations instead of two classes: both speak the same protocol, only addresses and the list format differ.
- Requests are honest: our own generic `User-Agent`, no client imitation. Community tools that make OpenCode's free tier accept other clients exist; using such a method is rejected, since it goes against the provider's stated rule and could end the account.
- No `response_format`: kenari documents that some providers reject it with 400, which would look like our own error. The prompt asks for JSON and the parser is strict.
- 401, 402, and 403 are treated as "this provider refuses our account", not as a malformed request: move on and rest the provider for an hour. A 400 or 404 whose error code says the model is unknown counts as "model not available". Every other 4xx stops.
- A second attempt gets `min(20 s, time left)`; no attempt starts with less than 3 s left. The user's cancellation aborts the provider call.
- `redirect: "error"`, base URLs must be `https` (http only with `KAS_E2E=1`), and answers are read up to 64 KiB.
- Kenari rate: 5 per minute, the documented figure for a new account, as a constant. Its other limits show up as 429 with `Retry-After`, which rest times honour (cap 24 h, for the daily limit).
- Rest state is per process, like the existing limiter. There is one instance.

### 7. Parsing (`src/lib/domain/receipt.ts`, pure)
Fields `total`, `tanggal`, `toko`, `keyakinan` (`tinggi`, `sedang`, `rendah`; anything else is `rendah`). `item` from the brief is not requested and is dropped: nothing would show it, and less receipt content then passes through. Separators must form groups of three; a final `,00` or `.00` is removed; other decimals are refused rather than guessed. Two-part dates are read day first. "Today" is an argument.

### 8. Quota in Postgres
```
scan_usage_day  (day date PK, used int CHECK (used >= 0))
scan_usage_user (user_id uuid FK CASCADE, day date, used int CHECK (used >= 0), PK (user_id, day))
scan_take(p_now timestamptz, p_cap int, p_user_cap int) -> (granted, reason, day, used, user_used)
scan_refund(p_day date) -> void
scan_quota(p_now timestamptz) -> (used, user_used, resets_at)
```
- The user comes from `app.user_id` inside the functions (called through `withUser`), not from a parameter, so no caller can count for someone else. Without an identity they raise.
- `scan_take` creates both rows if missing, locks the shared row first and then the user's (always in this order), checks both, then raises both. It also deletes rows older than 7 days.
- `FORCE` RLS on both. The shared table has no policy for `kas_app`; the per-user table allows only `SELECT` of own rows, and `kas_app` gets no write grant. Owner-only policies serve the functions.
- `day` is `(p_now AT TIME ZONE 'Asia/Jakarta')::date`. `p_now` comes from `deps.now()`, as in the reminder function, so tests can move the clock.
- Rejected: counting in memory (lost at each deploy), one row per scan (stores when each user scanned, which is more than needed).

### 9. Category suggestion
Pure function over this and last month's decrypted entries: normalise the shop (case, punctuation, legal prefixes such as PT and CV), most frequent category wins, latest breaks a tie. Then about 40 well-known Indonesian shops mapped to words (for example "pertamina" to transport, "bensin") that are looked up in the user's category names.

### 10. Tests without providers
Unit and db tests inject `fetch`. The e2e server gets base URLs of a small local fake provider and `SCAN_ENABLED=1`; a second fake-off state is tested by rendering, not by a second server. Test receipts are generated images with invented text.

## Security impact

- **New exposure:** receipt content is readable in server memory and at an external service. Mitigation: opt-in, versioned consent, no storage, no content in logs, a request type that cannot carry anything else.
- **New metadata:** the server learns how many scans a user made on each of the last 7 days. Nothing else is stored.
- **Untrusted input:** images are never decoded on our server, only their first bytes are checked. Model output passes a strict parser, is rendered as text by React, and needs the user's tap.
- **Outbound calls:** fixed hosts from configuration; no user-supplied URL.
- **Unchanged:** key derivation, entry encryption, vault format, session handling, CSP, and the push-only Service Worker.
- AGENTS.md and `openspec/config.yaml` currently say that the server must never see readable amounts. Both get one sentence naming this exception, so later work does not treat it as a precedent.

## Migration Plan

1. The migration only adds tables and functions; the old version keeps running with it.
2. Deploy with `SCAN_ENABLED` unset: no visible change.
3. Owner raises the Caddy body limit, adds the variables, tries `scan:try`, then sets `SCAN_ENABLED=1` and redeploys.
4. Rollback: unset `SCAN_ENABLED`. Tables can stay.

### Owner steps (to be listed in the PR)

Infisical, environment `prod`: `SCAN_ENABLED`, `SCAN_DAILY_CAP=25`, `SCAN_USER_DAILY_CAP=3`, `SCAN_CHAIN`, `OPENCODE_API_KEY`, `KENARI_API_KEY`.

Caddy: `06-caddy.sh` rewrites the whole site file, so look at the current one first:
```
ssh core-01 "sudo cat /etc/caddy/sites/kas.conf"
scp -i ~/.ssh/core-01 bootstrap/06-caddy.sh core-01:~/
ssh -t core-01 "sudo DOMAIN=kas.ardwiinoo.my.id APP=kas APP_PORT=3003 MAX_BODY=2MB bash ~/06-caddy.sh"
```
(run from the `infra` repository). If the current `max_size` is already 2MB or more, nothing needs to change.

## Risks / Trade-offs

- Free models are best effort and can disappear → the chain is configuration, and manual recording never depends on it.
- A wrong amount looks plausible → always review, low confidence in words, "Urungkan" after saving.
- A slow model uses up most of the 35 seconds → order the chain by measured speed from `scan:try`.
- 25 scans a day are shared by tens of users → caps are settings.
- The external service may keep photos → stated in the consent; choosing models with a published no-retention policy reduces it.

## Open Questions

1. Decided by the owner on 26 December 2026: production starts with `opencode=deepseek-v4.1-flash,kenari=glm-4-6v-flash:free`. The first is paid (a rough estimate of 0.40 US dollars a month at 25 scans a day, assuming 3,000 input and 300 output tokens each) and has a published no-retention policy. Receipts that fall back to the second meet a data policy that kenari does not state. "OpenCode free first" was dropped because it is against OpenCode's rules.
2. Reading quality, speed, and image token counts need a trial with the owner's keys (task 8.1).
