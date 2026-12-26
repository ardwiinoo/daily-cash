# Design

## Context

`src/lib/server/scan/reader.ts` sends `max_tokens: 2000` and no reasoning field. `service.ts` has fixed limits of 20 s per attempt and 35 s per scan. The phone gives up after 60 s.

### Verified on 26 December 2026

kenari (`/en/docs/chat.md`, `/en/docs/reasoning.md`, `/en/docs/errors.md`, `GET /v1/models`):

- `reasoning_effort` accepts `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. The `reasoning` object wins when both are sent. `max_tokens` includes reasoning. All as described in the request for this change.
- A level that a model does not list is changed to the highest listed level at or below it, or passed on. Models without reasoning ignore the fields. A 400 because of the setting should therefore be rare, but a provider may still refuse it.
- For models with `reasoning_toggle: true` the docs name `reasoning: {"enabled": false}` as the off switch, and say that a model without the toggle "may keep thinking" when it is used.

| Model | `reasoning_options` | `reasoning_toggle` | Documented way to switch off |
| --- | --- | --- | --- |
| `nemotron-3-5-super-vl:free` | none, low, medium, high | false | `reasoning_effort: "none"` |
| `nemotron-3-nano-omni-30b-a3b-reasoning:free` | none, low, medium, high | false | `reasoning_effort: "none"` |
| `glm-4-6v-flash:free` | not listed | **true** | `reasoning: {"enabled": false}` |

OpenCode: the model list says that `deepseek-v4.1-flash` can reason, has a toggle, and knows the levels low, high, and max. The Zen documentation page names no request field for any of this.

Not verified: whether any model really stops thinking, and how fast it is then. That needs the owner's key and `--each`.

## Goals / Non-Goals

**Goals:** a scan answers within the limits, and a failed one can be explained from the log alone.

**Non-Goals:** guarantee that a free model is up or reads well.

## Decisions

1. **The off switch follows the model list.** With `none`, a kenari model listed with `reasoning_toggle: true` gets `reasoning: {"enabled": false}`; every other kenari model gets `reasoning_effort: "none"`. Only one of the two is sent, because the object would win. Any level but `none` always uses `reasoning_effort`. If the list could not be read, `reasoning_effort` is used. Alternative: `reasoning_effort` for all. Simpler, but `glm-4-6v-flash:free`, which used the full 20 s in production, does not list that level.
2. **Refusal**: a 400 whose `param`, `code`, or message mentions reasoning, effort, or thinking. The message is only matched, never logged. Next steps: `low`, then nothing (a configured level other than `none` goes straight to nothing). Retries stay within the same attempt and its time limit, but each counts for kenari's rate of 5 per minute. The step that got past the refusal is kept in memory per model until a restart.
3. **OpenCode gets no reasoning field**, and a test keeps it that way.
4. **`max_tokens` 1000 when reasoning was asked to be off, 2000 otherwise.** The answer is one object of roughly 100 tokens, so 1000 leaves ample room and stops a model that thinks anyway much earlier. A single lower value for all would be a mistake: OpenCode's model may think by default, and with 1000 tokens it could be cut off before its answer.
5. **Only `message.content` is parsed.** `null`, missing, or blank content, or `finish_reason: "length"`, is `garbled`, and the next model is tried.
6. **Log**: `{"ev":"scan.try","provider","model","result","http","code","finish","empty","ms"}`. Fields without a value are left out. `code` and `finish` come from outside, so they are kept only when they match `^[a-z_]{1,40}$`. One line per request, so a retry is visible as `"result":"param"`.
7. **Time limits**: `SCAN_TRY_TIMEOUT_MS` 3000 to 45000 (default 20000), `SCAN_BUDGET_MS` 5000 to 50000 (default 35000). 50 s stays below the 60 s of the phone. Anything else uses the default with a warning. The text "Paling lama sekitar setengah menit." becomes "Bisa sampai satu menit.", which is true for every allowed value.
8. **`--each`** asks every model once, in order, one at a time, through the same reader, with the per-attempt limit but without rests, attempt limit, or total budget. It waits when kenari's free rate would be exceeded. The table has provider, model, result, HTTP status, duration, JSON yes or no, total, and date.

9. **Timeouts rest too** (decided by the owner): a model that used its full time is skipped for 5 minutes. One that was cut short by the scan's end is not, because it did not get a fair chance.
10. **Lighter upload** (asked for by the owner): the phone starts at JPEG quality 0.7 instead of 0.85 and shrinks with high smoothing. Measured on one invented, noisy 3000x4000 receipt: 298 KB before, 101 KB after, with small text at least as readable, for about 45 ms more work on a desktop. The photo stays binary on the way to our server, because base64 adds about a third; only the providers need base64, inside their request.

## Security impact

No new data leaves the server. Error messages, answers, and reasoning are never logged. The table shows the total and date of the owner's own file in the owner's own terminal only.

## Risks / Trade-offs

- A model may ignore the setting. → The token limit stops it early, and the log shows `finish: "length"` and `empty: true`.
- Less thinking may mean misread totals. → The person reviews every result, and `--each` shows it before production does.

## Migration Plan

No migration. All new variables are optional. Rollback is a redeploy of the previous image.

## Open Questions

None.
