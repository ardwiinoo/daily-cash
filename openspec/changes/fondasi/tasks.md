# Tasks

## 1. Skeleton and tooling

- [x] 1.1 Read the Next and Prisma guides in `node_modules/next/dist/docs/`, create the Next + TS skeleton, pin `next`, `prisma`, `@prisma/client`, `@prisma/adapter-pg` exactly; verify `npm ci && npm run build` succeeds.
- [x] 1.2 `check:pins` script + unit test "Core dependency versions pinned exactly" (fails for `^`, passes for exact).
- [x] 1.3 Set up `lint`, `typecheck`, `test:unit` (vitest) with one sample test; ban `alert/confirm/prompt` via a lint rule + test "Feedback without native dialogs"; verify all three are green.
- [x] 1.4 `.env.example` with empty values; verify `.env` stays in `.gitignore`.

## 2. Design tokens and scanner

- [x] 2.1 Write `src/styles/tokens.css` (palette, Inter + tabular figures, 4 px spacing, radii, 150–250 ms motion, reduced-motion); unit test "Typography and spacing".
- [x] 2.2 `scripts/scan-tokens` + test "All styling goes through tokens" (hex/px/font-size, `token-ok`, `tokens.css` excluded); `npm run tokens` green.
- [x] 2.3 `scripts/contrast` + test "Pastel palette with verified contrast" (pass and fail at 4.4:1); record in DECISIONS.md if any palette value must change (ask the owner before changing a color).

## 3. Schema and RLS

- [x] 3.1 Prisma schema for the seven tables per PRD 7.1 (no `legacy_*`), uuid, `occurred_on date`; initial migration produces the schema; verify `prisma migrate deploy` on synthetic Postgres.
- [x] 3.2 Migration SQL: `ENABLE` + `FORCE` RLS and `NULLIF` policies on `entries`, `vault`, `reminders`, `push_subscriptions`; `CHECK` ciphertext ≤ 4096 and vault ≤ 65536; `WITH CHECK` on policies.
- [x] 3.3 `SECURITY DEFINER` function `find_session` (pinned search_path, restricted EXECUTE); app role without superuser/BYPASSRLS.
- [x] 3.4 Transaction helper `withUser(userId, fn)` using `set_config(..., true)`.
- [x] 3.5 `test:db`: tests "Cross-user isolation with RLS" (four scenarios), "Database stores only ciphertext…" (table shape, 4 KB/64 KB limits), and `find_session`; all green on real Postgres.
- [x] 3.6 Ask the owner to review the schema (data shape) before continuing; record the outcome.

## 4. Service: healthz and network

- [x] 4.1 `src/lib/api/healthz.ts` (`Request -> Response`) + thin `route.ts`; db test "Health check" (200 and 503 without leaking errors).
- [x] 4.2 Client-IP function (last `X-Forwarded-For` entry) in `src/lib/api`; unit test "X-Forwarded-For chain".
- [x] 4.3 Server listens per container config; config test "Address binding" on `compose.yaml`.

## 5. Base components

- [x] 5.1 Button, Chip (1.5 px border), Field; unit render tests + axe.
- [x] 5.2 Sheet (lazy-loaded, focus trap, Esc, restore focus, reduced-motion) and Toast (`role="status"`); e2e tests "Sheet keyboard navigation", "Toast readable by screen readers", "Reduced motion".
- [x] 5.3 Five-tab bar with icon + label, `aria-current`; test "Five tabs".
- [x] 5.4 Gallery `/galeri` (404 unless `KAS_GALLERY=1`) and e2e axe test "Accessible base components" in all states; viewport test "Viewport allows zoom".
- [x] 5.5 Playwright pinned to `Asia/Jakarta` + `id-ID`; verify `TZ=UTC npm run test:e2e` is green.

## 6. Quality gates

- [x] 6.1 `scripts/budget` (gzip per route, 150 KiB) + test "Route exceeds budget" with a synthetic manifest; `npm run budget` green on a real build.
- [x] 6.2 `scripts/scan-secrets` that never prints values + test "Secret written in code" using synthetic fixtures; green on the repo.
- [x] 6.3 `npm audit --audit-level=high` as a script; test/verify "High audit finding" (script fails on non-zero exit).

## 7. Container, CI/CD, and documentation

- [x] 7.1 Multi-stage non-root Dockerfile + `compose.yaml` (read_only, cap_drop ALL, no-new-privileges, tmpfs, mem_limit, healthcheck, `127.0.0.1:3003`); config test "Container configuration check"; verify `docker build` and a healthy container locally.
- [ ] 7.2 CI workflow: all gates + Trivy HIGH/CRITICAL; verify via `act`/PR that each gate runs.
- [x] 7.3 CD workflow: GHCR, Infisical OIDC, SSH `app-deploy kas <sha>`, no container log printing; no other deploy path.
- [x] 7.4 Fill the "Perintah" section of AGENTS.md with the scripts that exist; verify each listed command runs.
- [x] 7.5 List the owner tasks (outside the repo): Infisical project `kas`, `newdb.sh kas`, `db:kas` in backup + restore test, Caddy `kas.conf`, DNS `kas.ardwiinoo.my.id`; flag them as needing the owner in the report.
- [x] 7.6 Final verification: all CI gates green, scenarios "Healthy deploy"/"Failed deploy" tested after the owner finishes 7.5 (or recorded as untested), update `docs/DECISIONS.md` (local), prepare the report (done, evidence, own decisions, needs owner).
