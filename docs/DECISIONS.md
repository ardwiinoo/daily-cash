# DECISIONS

Keputusan kecil yang diambil agen (tidak menyentuh bagian 6, 7, 11 PRD). Format: keputusan, alasan.

## Fase 1

### Keputusan D1 sampai D6 (PRD bagian 3)

Pemilik belum menjawab, jadi dipakai nilai tebal PRD: D1 enkripsi ujung ke ujung = ya; D2 alamat `kas.ardwiinoo.my.id` (DNS only); D3 pendaftaran dengan undangan; D4 passkey ditunda ke 2d; D5 chart SVG buatan sendiri; D6 antrean offline = ya (3e). Pemilik boleh mengubah kapan saja sebelum fasenya.

### Dependensi

- **Next 16.2.12 naik ke 16.4.6.** `npm audit` melaporkan 1 kritis dan beberapa tinggi di 16.2.12 (RCE di server Windows/Image Optimization/`next/og`, cache poisoning). Gerbang CI mensyaratkan audit tanpa temuan tinggi, jadi naik ke versi yang ditambal. Build dan halaman diverifikasi ulang.
- **Prisma dipatok `7.10.1` (eksak)** untuk `prisma`, `@prisma/client`, `@prisma/adapter-pg`. Tag `latest` kini menunjuk 8.0.0-rc, sedangkan PRD menyebut Prisma 7.
- **`overrides`** untuk `effect` (^3.22.5, dari CLI Prisma) dan `serialize-javascript` (^7.1.4, dari Workbox/PWA). Keduanya hanya alat build/CLI dan kena advisori tinggi; hasil `npm audit`: 0 temuan.
- `@types/node` ^24 (cocok Node 24; vitest meminta 22 ke atas). Ditambah `vitest`, `dotenv` (eksplisit, dipakai `prisma.config.ts`), `@types/pg`.
- Aksi GitHub dipatok dengan tag mayor (`@v4` dst.), bukan SHA, karena SHA tidak bisa diverifikasi tanpa jaringan di sesi ini. Ganti ke SHA bila ingin lebih ketat.

### Repo

- `clear.mjs` dihapus (merujuk model `Transaction` yang sudah tidak ada) bersama `listModels.mjs`.
- `public/sw.js` dan `public/workbox-*.js` dikeluarkan dari git; pola `swe-worker-*.js` dan `.map` ikut di `.gitignore`.
- Aset bawaan create-next-app di `public/` (file.svg, globe.svg, next.svg, vercel.svg, window.svg) dihapus: tidak dipakai.
- `.windsurf/`, `.agents/`, `.claude/` **tidak disentuh** (butuh persetujuan pemilik, PRD 8.9).
- `/docs` di `.gitignore` (perubahan lokal pemilik) diganti `/docs/PRD.md`; lihat catatan di bawah.
- Halaman lama (Catat, Ringkasan, Riwayat, Profil, `actions.ts`, `BottomBalance`, `TopBar`, `lib/prisma.ts`) dihapus karena bergantung pada model auth dan skema lama yang harus dibuang (PRD bagian 2). Kode numpad lama tetap ada di riwayat git (`85bbe02`) untuk dirujuk di Fase 3a. Rute `/profile` menjadi `/profil` (sesuai label tab).
- Halaman Fase 1 hanya kerangka (judul + skeleton), tanpa data.

### Skema dan migrasi (1b)

- **Satu migrasi baseline** `20261130000000_baseline`: DDL tabel dari `prisma migrate diff`, lalu bagian tangan (batasan, RLS, fungsi, GRANT) di berkas yang sama supaya satu langkah atomik.
- **Tabel `legacy_claims`/`legacy_transactions` belum dibuat**: PRD 5 menyebutnya hanya selama masa migrasi, dan Fase 7 yang memakainya. Ditambahkan lewat migrasi di Fase 7a.
- **Nama role tetap `dailycash_app`** dirujuk migrasi (GRANT). Migrasi **menolak** berjalan bila role itu tidak ada, superuser, `BYPASSRLS`, `CREATEROLE`/`CREATEDB`, atau bila yang menjalankan adalah role aplikasi. Nama role migrasi bebas (tidak ditulis di SQL).
- **RLS memakai `NULLIF(current_setting('app.user_id', true), '')::uuid`.** Setelah `set_config(..., true)` selesai, nilainya menjadi string kosong (bukan NULL) di koneksi yang sama; tanpa `NULLIF`, kueri berikutnya galat cast. Ada tes untuk ini (koneksi dipakai ulang).
- **Kebijakan `owner_functions`** (`USING (app_is_owner())`) pada empat tabel RLS. `FORCE ROW LEVEL SECURITY` juga mengikat pemilik, sedangkan fungsi `SECURITY DEFINER` berjalan sebagai pemilik; tanpa jalur ini fungsi penjadwal tidak bisa membaca `reminders`. `app_is_owner()` benar hanya bila `current_user` = pemilik tabel, jadi role aplikasi tidak melewatinya (diuji).
- **`session_lookup` mengembalikan `session_id`, `user_id`, `created_at`, `expires_at`** (PRD menyebut `user_id` dan kedaluwarsa). `session_id` dipakai untuk "keluar dari perangkat ini" dan `created_at` untuk batas mutlak 90 hari (6.2).
- **Hak tabel `sessions` diperketat**: role aplikasi tidak punya `SELECT` pada `token_hash` dan `UPDATE` hanya `last_used_at`/`expires_at`. Penghapusan sesi harus lewat `id`/`user_id`, bukan `token_hash`. Ini tidak mengubah desain 6.2 (token tetap di-hash SHA-256); hanya membatasi hak.
- **Penjadwal (`reminders_due`) menghitung jendela di SQL**: jam lokal sama dengan atau setelah jam pengingat dan kurang dari jam + 30 menit, hari dalam bitmask, `last_sent_on` bukan hari ini, dan belum ada entri hari ini. Zona waktu tidak valid di satu baris dilewati (tidak menggagalkan yang lain). Jendela yang melewati tengah malam (mis. 23:50) tidak dilanjutkan ke hari berikutnya; dianggap kasus langka.
- **`reminder_mark_sent`** menolak tanggal di luar plus/minus 1 hari dari sekarang agar tidak bisa dipakai menahan pengingat jauh ke depan.
- **Batasan basis data tambahan** (pertahanan kedua): ciphertext entri maksimal 4 KB, blob vault maksimal 64 KB, format `time_local`, bitmask hari 0..127, `token_hash` sesi 32 byte. Batas 50.000 entri per akun dibiarkan untuk lapisan aplikasi (Fase 2).
- **Belum diperketat, catatan untuk Fase 2**: `users` dan `invites` tanpa RLS (sesuai PRD) dan role aplikasi punya hak tabel penuh pada `users` (termasuk `auth_hash`). Pencarian akun saat login sebelum identitas diketahui bisa dipersempit dengan fungsi `SECURITY DEFINER` serupa `session_lookup`. Diusulkan di 2a; tidak dikerjakan di Fase 1 karena menyentuh bagian 6.
- Klien Prisma dibuat malas (`getPrisma()`) dan memakai `DATABASE_URL` (role aplikasi). `prisma.config.ts` memakai `MIGRATE_DATABASE_URL` untuk CLI, jatuh ke `DATABASE_URL` bila tidak ada.
- `withUser()` memvalidasi bentuk UUID sebelum `set_config`.

### Kontainer dan operasional (1a, 1c)

- Dua image dari satu Dockerfile: `runner` (aplikasi) dan `migrate` (CLI Prisma + folder migrasi), keduanya di GHCR (`daily-cash` dan `daily-cash-migrate`). Alasan: aplikasi tetap kecil dan tanpa CLI atau `MIGRATE_DATABASE_URL`.
- Node 24 alpine. Server standalone mendengarkan `0.0.0.0` **di dalam** kontainer (wajib agar port Docker bisa diteruskan); keterikatan ke host dibatasi lewat `ports: 127.0.0.1:3003:3003`.
- Pengerasan tambahan di compose: `read_only`, `tmpfs` untuk `/tmp` dan `.next/cache`, `cap_drop: ALL`, `no-new-privileges`. Heap Node dibatasi 224 MB di bawah `mem_limit` 320m. Angka harus diukur di VPS (DEPLOY.md langkah 9).
- Healthcheck memakai `node -e fetch(...)` (tanpa curl di image). `/api/healthz`: 200 bila `SELECT 1` berhasil, 503 bila tidak; tanpa detail galat.
- Deploy mengikuti pola Tunas (`deploy.yml`): secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, vars `APP_DIR`, `appleboy/ssh-action@v1.2.5`; versi aksi lain disamakan dengan Tunas (checkout v7, buildx v4, login v4, build-push v7); tanpa `VPS_HOST` deploy dilewati dengan peringatan. Karena ssh-action tidak memakai forced command, skrip `remote-deploy.sh` (disalin pemilik ke `APP_DIR`, di luar checkout) dipanggil dari `script:`. Skrip memvalidasi SHA, menjalankan migrasi sebelum mengganti aplikasi, menunggu `healthy`, dan memulihkan ke SHA sehat terakhir bila gagal. Kompromi: kunci tidak bisa dibatasi ke satu perintah dan host key tidak diverifikasi (sama dengan Tunas).
- Header keamanan dasar (`nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `X-Frame-Options: DENY`) di `next.config.ts`; HSTS di blok Caddy. **CSP dengan nonce ditunda ke 2c** sesuai rencana fase PRD.
- Pemindaian rahasia memakai skrip sendiri (`scripts/scan-secrets.mjs`, tanpa dependensi, juga memindai riwayat git) agar CI tidak bergantung pada aksi pihak ketiga. Nilai yang cocok tidak pernah dicetak.
- Dokumen operasional dipindah ke `docs/` (permintaan pemilik). `.gitignore` kini hanya mengabaikan `/docs/PRD.md` (sebelumnya `/docs`), supaya ketiga dokumen terlacak sedang PRD tetap lokal.

### UI (1d)

- Satu berkas `components.css` untuk komponen dasar (kelas `dc-*`), semuanya memakai variabel `tokens.css`; ada tes yang melarang heksa di luar `tokens.css`.
- Sheet memakai elemen `<dialog>` bawaan (fokus terkunci, Esc, latar tidak bisa disentuh), bukan pustaka.
- Hasil skrip kontras: semua pasangan lulus AA dan semua angka tabel PRD 9.1 cocok dalam plus/minus 0,1.

### Catatan alat

- Vitest di Windows gagal ("failed to find the runner") bila direktori kerja memakai huruf drive kecil (`c:\...`) seperti pada shell bawaan sesi ini; jalankan dari `C:\...` (huruf besar). Tidak berpengaruh di CI (Linux).
