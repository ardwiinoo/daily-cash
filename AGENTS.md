# AGENTS.md

Kas Harian v3: PWA pencatat uang harian. Next.js, TypeScript, Prisma, Postgres. Bahasa produk dan UI: Indonesia. Pengembangan **spec-driven** dengan OpenSpec.

## Cara kerja (wajib)

1. **Spec dulu, kode kemudian.** Perilaku didefinisikan di `openspec/specs/` dan di *change* aktif `openspec/changes/<nama>/`. Jangan menambah perilaku yang tidak ada di spec. Bila spec salah atau kurang, ubah spec lewat change, bukan diam-diam di kode.
2. Satu change = satu cabang = satu PR. Urutan kerja: baca `proposal.md`, spec delta, `design.md`, lalu kerjakan `tasks.md` berurutan dan centang saat selesai. Setelah PR digabung, arsipkan change (`/opsx:archive`).
3. Setiap `#### Scenario` di spec harus punya tes (unit, db, atau e2e). Nama tes menyebut nama requirement-nya.
4. **Next.js di repo ini bisa berbeda dari pengetahuan umum.** Baca panduan terkait di `node_modules/next/dist/docs/` sebelum menulis kode Next. Perhatikan peringatan deprecasi. Hal yang sama untuk Prisma.
5. Keputusan kecil yang tidak menyentuh keamanan atau data: putuskan, lalu catat di `docs/DECISIONS.md` (lokal, tidak di-commit) dan sebut di laporan. Keputusan yang menyentuh keamanan, enkripsi, atau bentuk data: berhenti dan tanya pemilik.
6. Laporan saat selesai: (a) apa yang selesai, (b) bukti (perintah dan hasil), (c) keputusan sendiri, (d) hal yang butuh pemilik. Singkat.

`docs/` tidak di-commit dan tidak terbaca di mesin lain. Semua yang agen perlu tahu ada di berkas ini dan di `openspec/`.

## Rahasia dan data

- Jangan pernah menulis kunci, token, `DATABASE_URL`, kunci VAPID, frasa pemulihan, atau isi `.env` ke kode, log, PR, atau laporan. Hanya `.env.example` dengan nilai kosong. Tidak ada berkas rahasia di VPS (rahasia ada di Infisical, ditulis ke tmpfs oleh pipeline).
- Tes memakai data sintetis. Jangan mencetak isi catatan, nominal, nama langganan, atau frasa di log.
- Server **tidak boleh** memuat nominal, kategori, catatan, nama, atau data langganan dalam bentuk terbaca. Hanya ciphertext dan metadata minimum (`occurred_on`, ukuran, `user_id`).
- **Satu-satunya pengecualian: pindai struk** (`POST /api/scan`, spec `receipt-scan`). Dengan persetujuan pengguna, foto struk dan hasil bacanya terbaca di memori server selama satu permintaan dan dikirim ke penyedia AI. Tidak pernah disimpan, di-log, atau di-cache. Jangan jadikan ini contoh untuk fitur lain.

## Aturan keamanan yang tidak boleh dilanggar

- Identitas pengguna hanya dari cookie sesi di server. Tidak ada parameter `userId`/`userCode` dari klien. Rute baru wajib ditambahkan ke tes IDOR.
- Tabel pengguna memakai RLS (`FORCE`), kebijakan `NULLIF(current_setting('app.user_id', true), '')::uuid`. Akses lintas pengguna hanya lewat fungsi `SECURITY DEFINER` yang sempit.
- Kripto hanya WebCrypto dan pustaka teraudit (`@scure/bip39`, `@noble/hashes`). Dilarang membuat primitif sendiri. AES-256-GCM dengan AAD `user_id ‖ entry_id ‖ key_version ‖ v`. Ciphertext yang diubah satu bit harus ditolak (tes).
- CSP dengan nonce, tanpa `unsafe-inline` untuk skrip. Service Worker hanya men-cache aset statis (`/_next/static/`, gambar, font), **tidak pernah** halaman, RSC, atau `/api/*`.
- Aplikasi hanya terikat ke `127.0.0.1` di host. IP klien = entri terakhir `X-Forwarded-For`.

## Prinsip produk yang memengaruhi kode

- **Yang memotong saldo hanya catatan nyata.** Prakiraan (mis. tagihan langganan yang belum ditandai dibayar) tidak pernah masuk ke saldo, ringkasan, donat, atau "terpakai" target.
- Status tagihan langganan **diturunkan**, bukan kolom: ada entri dengan id `subEntryId(subId, period)` = dibayar; ada kunci di `vault.skips` = dilewati; selain itu menunggu atau terlambat. Lihat spec `subscriptions`.
- Semua hitungan tanggal menerima "hari ini" sebagai argumen (tanpa memanggil jam global di logika murni) agar dapat dites dengan jam palsu.
- Uang = bilangan bulat rupiah. Tidak ada `Float`.

## Kode dan gaya

- Logika domain murni di `src/lib/domain/*` tanpa efek samping dan tanpa impor React; diuji unit.
- Rute API ditulis sebagai fungsi murni `Request -> Response` di `src/lib/api/*`; `route.ts` hanya membungkus. Memudahkan tes dengan Postgres sungguhan.
- Semua warna, ukuran, dan font lewat variabel di `src/styles/tokens.css`. Dilarang nilai heksa, angka piksel, atau `font-size` di luar token (dipindai di CI; pengecualian lewat komentar `token-ok`).
- Tanpa `alert`/`confirm` bawaan peramban; pakai sheet dan toast.
- Teks UI Bahasa Indonesia, nada lembut, tidak menghakimi.
- Pin versi **eksak** untuk `next`, `prisma`, `@prisma/client`, `@prisma/adapter-pg`. `npm audit` tanpa temuan tinggi adalah gerbang CI.

## Anggaran dan kualitas (gerbang CI)

- JS awal ≤ 150 KiB gzip per rute; LCP ≤ 2,5 dtk; CLS ≤ 0,1 (profil ponsel menengah, 4G lambat). Kerangka sudah ±128 KiB, jadi pecah kode (muat malas sheet, halaman berat, daftar kata) sejak awal.
- axe tanpa pelanggaran WCAG A/AA di semua layar dan keadaan.
- Tes e2e dikunci ke zona `Asia/Jakarta` dan `id-ID`; jam palsu dibuat dari waktu dinding Jakarta; verifikasi juga dengan `TZ=UTC`.

## Perintah

Semua dijalankan dengan `npm run <nama>`:

- `dev`, `build`, `start`: pengembangan, build, dan server produksi (standalone, `127.0.0.1:3003`).
- `lint`, `typecheck`: gerbang statis.
- `test:unit`: vitest tanpa basis data. `test:db`: vitest dengan Postgres nyata (butuh Postgres lokal di `127.0.0.1:54329`; variabel `TEST_PG_*` opsional, lihat `tests/db/env.ts`); membuat DB `kas_test` baru dan menjalankan migrasi sungguhan.
- `test:e2e`: Playwright (Asia/Jakarta, id-ID); jalankan juga dengan `TZ=UTC`. Butuh `npm run build`, `npx playwright install chromium`, dan Postgres lokal (sama dengan `test:db`); membuat DB `kas_e2e` dan menjalankan server dengan `KAS_E2E=1` (hanya untuk tes: menerima Origin http dan menonaktifkan `upgrade-insecure-requests`; deploy tidak pernah menyetelnya).
- `tokens` (pemindai token), `contrast` (kontras palet), `budget` (JS awal per rute, setelah build), `scan:secrets`, `check:pins`, `check:migrations`, `audit:high`.
- `scan:try -- <berkas>`: untuk pemilik; membaca satu gambar struk lewat `SCAN_CHAIN` dan kunci di `.env` lokal, hanya mencetak hasil terurai. Dengan `--each`: tabel perbandingan semua model di `SCAN_CHAIN`.
- Galeri komponen `/galeri` hanya aktif bila `KAS_GALLERY=1` (tes e2e); produksi menjawab 404.

## Migrasi

- **Migrasi harus kompatibel mundur** dengan versi aplikasi sebelumnya (expand/contract): kontainer lama masih berjalan saat migrasi dan rollback meninggalkan skema baru. Tambah kolom/tabel baru (nullable atau berdefault) dulu; hapus, ganti nama, ubah tipe, atau `SET NOT NULL` hanya di rilis berikutnya setelah tidak ada yang memakainya.
- `npm run check:migrations` menolak pernyataan destruktif kecuali baris sebelumnya `-- contract-ok: <alasan>`. Ini pengaman kecelakaan, bukan bukti; tinjauan tetap wajib.
- Migrasi dijalankan di server oleh image `migrate` dengan peran pemilik (`MIGRATE_DATABASE_URL` saja); aplikasi berjalan sebagai `kas_app`.

## Deploy

Ke VPS core-01 dengan pola repo `infra` (`05-app-deploy.sh` v2). Kontrak server:

- Pipeline menjalankan lewat SSH `deploy kas <sha40>` (forced command; kunci hanya untuk app `kas`) dan mengalirkan **satu** berkas env dari Infisical `prod` lewat stdin. Server memisahkan baris berawalan `MIGRATE_` ke `migrate.env` (hanya untuk kontainer migrasi) dan sisanya ke `app.env`. Aplikasi tidak pernah menerima `MIGRATE_*`.
- Compose dibuat oleh server (service `web`, kontainer `kas`, `127.0.0.1:3003:3003`, healthcheck `/api/healthz`, rahasia di `/run/secrets`). Repo tidak punya `compose.yaml`; jangan menambahkannya.
- Dua image per SHA: `ghcr.io/<repo>:<sha>` (target `runner`) dan `ghcr.io/<repo>-migrate:<sha>` (target `migrate`), keduanya dipindai Trivy sebelum push. Migrasi dijalankan sebelum penggantian kontainer; bila gagal, deploy dibatalkan dan versi lama tetap berjalan.
- Pipeline berstage: `ci.yml` hanya memanggil `test.yml` (semua gerbang) lalu `build.yml` (build, Trivy, push); `deploy.yml` terpisah dan berjalan setelah `ci` sukses.
- Cabang: CI dan deploy berjalan untuk `v3` dan `main` (v3 dideploy dari cabang `v3` sampai cutover); `workflow_dispatch` dengan input `sha` untuk redeploy dan rollback.
- Rahasia dari Infisical lewat OIDC, tanpa berkas rahasia di server. Jangan menambah jalur deploy lain.
