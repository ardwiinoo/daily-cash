# Kas Harian

PWA pencatat uang harian (Next.js, Prisma 7, Postgres). Rencana lengkap ada di `docs/PRD.md` (tidak ikut git, ada di .gitignore).

- Pengembangan: `npm ci`, salin `.env.example` ke `.env`, `npm run dev`.
- Tes: `npm run test:unit`; tes basis data butuh Postgres sekali pakai: atur `TEST_ADMIN_DATABASE_URL` (superuser) lalu `npm run test:db`.
- Pemeriksaan: `npm run lint`, `npm run typecheck`, `npm run contrast`, `npm run scan:secrets`.
- Deploy dan langkah pemilik: `docs/DEPLOY.md`. Keputusan: `docs/DECISIONS.md`. Kemajuan: `docs/PROGRESS.md`.
