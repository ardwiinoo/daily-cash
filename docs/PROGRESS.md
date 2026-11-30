# PROGRESS

## Fase 1: Fondasi dan platform (cabang `feat/fase-1-fondasi`)

- [x] 1a. Bersihkan repo (Scan AI, `@google/generative-ai`, `geminiApiKey`, `listModels.mjs`, `clear.mjs`, `sw.js`/`workbox` keluar dari git), `output: "standalone"`, Dockerfile non-root, compose (`127.0.0.1:3003`, `mem_limit 320m`), `/api/healthz`, `docs/DECISIONS.md`, `docs/PROGRESS.md`.
- [x] 1b. Skema baru + migrasi baseline (`prisma migrate`), role aplikasi terbatas, RLS, fungsi `SECURITY DEFINER` sempit, pembantu `withUser`.
- [x] 1c. CI/CD (lint, tes, build, GHCR, deploy SSH dengan migrasi lebih dulu) dan `docs/DEPLOY.md`.
- [x] 1d. `tokens.css`, skrip kontras, komponen dasar (Tombol, Kartu, Chip, Sheet, Toast, Skeleton), bilah navigasi bawah, viewport bisa di-zoom.

Gerbang yang butuh VPS/pemilik (belum bisa dibuktikan oleh agen): kontainer di VPS dengan HTTPS, `caddy validate`, cadangan + uji pulih, CI hijau di GitHub. Lihat `docs/DEPLOY.md`.

Berikutnya: Fase 2 (auth, sesi, enkripsi), setelah PR Fase 1 digabung dan pemilik menyelesaikan langkah di `docs/DEPLOY.md`.
