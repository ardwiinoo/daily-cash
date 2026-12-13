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

## Perbaikan sisa Fase 1

- `.env.example` kini terlacak (`!.env.example` di `.gitignore`); isinya hanya kunci tanpa nilai. Menggantikan contoh Supabase lama.
- Semua `/opt/kas-harian` menjadi `/srv/kas` (docs, skrip, komentar). `deploy/caddy/kas.caddy` menjadi `kas.conf` (pola `import sites/*.conf`), ditambah peringatan di `docs/DEPLOY.md` untuk memeriksa pola `import` dulu.
- `script_stop: true` dihapus dari `ci.yml` (input tidak dikenal `appleboy/ssh-action@v1.2.5`); `set -euo pipefail` di `remote-deploy.sh` menangani kegagalan.

## Fase 2 (2a, 2b, 2c; 2d passkey dilewati sesuai arahan)

### Pustaka dan kripto
- **BIP-39:** `@scure/bip39` (daftar kata Inggris), 16 byte dari `crypto.getRandomValues`. Tes memakai vektor BIP-39 resmi.
- **HKDF:** WebCrypto HKDF-SHA-256, garam tetap `kas-harian/v1`, `info` = `dc/id`, `dc/auth`, `dc/enc`. `enc_key` diturunkan langsung ke `CryptoKey` AES-GCM **non-extractable** (`deriveKey`), jadi byte kuncinya tidak pernah ada di JavaScript. Tes memakai vektor RFC 5869 (kasus 1 dan 3) dan pembanding independen `node:crypto`.
- **argon2id:** `@noble/hashes` (murni JS, teraudit, tanpa modul native yang merepotkan di image Alpine). Parameter m=19 MiB, t=2, p=1 (baseline OWASP), ±250 ms; paling banyak 2 hash bersamaan agar memori mesin bersama aman. Format string PHC dibuat sendiri (hanya serialisasi, bukan kripto). `auth_secret` sudah 128 bit, jadi parameter ini lebih dari cukup.
- **AAD** persis `user_id ‖ entry_id ‖ key_version ‖ v` (16+16+2+1 = 35 byte, UUID sebagai byte mentah). Untuk dokumen `vault`, `entry_id` = konstanta `00000000-0000-4000-8000-000000000001`; id entri dibuat acak oleh klien, jadi server tidak bisa menyuruh klien menerima blob vault sebagai entri (diuji).
- Entri: ciphertext = `nonce(12) ‖ ciphertext ‖ tag(16)`; batas 4096 byte dipaksa klien, API, dan CHECK basis data. Isi entri divalidasi saat enkripsi dan dekripsi (`amt` bilangan bulat > 0). Isi `vault` baru diwajibkan `{ v: 1, ... }`; skema isinya ditentukan di Fase 3.
- `SESSION_PEPPER` ada di `.env.example` sesuai PRD tetapi **belum dipakai**: token sesi 256 bit di-hash SHA-256 polos seperti PRD 6.2 (token acak penuh tidak butuh pepper).

### Sesi, auth, laju
- Rute API ditulis sebagai fungsi murni `Request -> Response` (`src/lib/api/*`) dan `route.ts` hanya membungkusnya. Alasan: dapat diuji langsung dengan Postgres sungguhan tanpa menjalankan Next, dan tidak memakai `next/headers` di rute data.
- **Satu sumber identitas:** `sessionFromRequest()` (cookie `__Host-session` -> SHA-256 -> `session_lookup`). Tidak ada parameter `userId`/`userCode` dari klien; tes pagar memeriksa kode sumber dan daftar rute terkunci (rute baru harus ditambahkan ke tes IDOR dulu).
- Perpanjangan sesi menulis ke DB paling sering sekali per jam; batas mutlak 90 hari menghapus sesi. Label perangkat hanya "Browser di OS" (tanpa IP).
- **Login:** pembatasan 5 gagal / 15 menit per `auth_lookup` **dan** per IP; blokir pertama 15 menit, berlipat dua per pelanggaran (maks 24 jam, riwayat pelanggaran dilupakan setelah 24 jam tenang). Respons terblokir 429 dengan pesan "Terlalu banyak percobaan"; ini tidak membocorkan keberadaan akun karena kunci pembatas dihitung juga untuk akun yang tidak ada. Pesan gagal selalu "Frasa tidak cocok"; akun tak ada tetap menjalankan argon2 (hash tiruan); waktu respons minimal 500 ms (`AUTH_MIN_RESPONSE_MS`).
- **Daftar:** 10 per jam per IP (dihitung semua percobaan). Pembuatan user dan pemakaian undangan satu transaksi (undangan tak valid = tidak ada akun). Frasa yang sudah terdaftar = 409 tanpa membakar undangan.
- **IP klien:** entri **terakhir** `X-Forwarded-For` (ditambahkan Caddy); aplikasi hanya terikat ke 127.0.0.1.
- **Origin:** semua metode selain GET/HEAD/OPTIONS wajib `Origin` sama dengan `APP_ORIGIN` (atau origin permintaan bila env kosong, hanya untuk dev/tes).
- Pembatas laju hidup di memori proses (satu instance); restart mengosongkannya (dicatat di DEPLOY).
- Log hanya nama kejadian (`login_failed`, `register_ok`, ...), tanpa frasa, rahasia, token, atau isi data.

### API data
- `PUT /api/entries/:id` idempoten via `INSERT ... ON CONFLICT (id) DO UPDATE`; id milik pengguna lain ditolak basis data (RLS) dan dipetakan ke 409; `DELETE` milik orang lain sama dengan tidak ada (404). `GET /api/entries?from&to` (maks 400 hari, 20.000 baris). Batas 50.000 entri per akun (422) diperiksa di API.
- `vault`: kunci optimistis `expectedVersion`; 409 mengembalikan versi dan blob terkini agar klien menggabungkan.
- Rentang tanggal `occurred_on` hanya divalidasi bentuk dan kewajaran (2000-2100); "tanggal masa depan ditolak" tetap aturan UI (Fase 3) karena zona waktu klien.

### CSP dan SRI
- `src/proxy.ts` membuat nonce per permintaan: `script-src 'self' 'nonce-…' 'strict-dynamic'` (tanpa `unsafe-inline`/`unsafe-eval` di produksi), `style-src 'self' 'nonce-…'` dan `style-src-attr 'unsafe-inline'` (hanya atribut `style=""` untuk ukuran skeleton), `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `connect-src 'self'`. Agar nonce terpasang, semua halaman dirender dinamis (`connection()` di layout root); halaman kini dinamis, bukan statis.
- **SRI hanya sebagian.** `experimental.sri` Next memberi `integrity` pada runtime/framework/main, tetapi tidak pada chunk halaman dan layout (`/_next/static/chunks/app/**`) pada render dinamis ber-nonce (diukur di e2e: 5 dari 8 skrip). Chunk itu tetap dibatasi nonce + `strict-dynamic` + `'self'`. Ini batasan fitur eksperimental Next; **PRD menyebut SRI untuk berkas statis, jadi ini kekurangan yang perlu diketahui pemilik.** Alternatif: hapus nonce dan pakai CSP berbasis hash/SRI saja (halaman statis), dengan kompromi yang menyentuh bagian 7 (tidak diambil tanpa persetujuan).
- `'strict-dynamic'` mengizinkan skrip yang dibuat oleh skrip tepercaya; tes e2e menguji vektor XSS nyata (handler inline `onerror`, URL `javascript:`) yang harus diblokir.

### Klien
- Kunci: `CryptoKey` non-extractable di IndexedDB (`kas-keystore`); "keluar" menghapusnya. Bila sesi sah tetapi kunci tidak ada (data situs dihapus), `KeyGuard` memanggil logout dan mengarahkan ke `/masuk` (tanpa ini terjadi putaran redirect karena halaman masuk mengalihkan yang bersesi).
- Frasa hanya hidup di state komponen; tidak ditulis ke storage mana pun (diperiksa e2e). Tombol Salin memakai `navigator.clipboard` dan menampilkan peringatan untuk menghapus dari papan klip.
- Struktur halaman: grup rute `(app)` (butuh sesi, ada bilah navigasi) dan `(auth)` (`/masuk`, `/daftar`).

### Alat uji
- `npm run test:unit` (tanpa DB), `npm run test:db` (Postgres sekali pakai), `npm run test:e2e` (Playwright + `next start` + DB sekali pakai; butuh `npm run build`). Playwright memakai `next start` walau `output: standalone` (hanya peringatan).

## Fase 3 (3a sampai 3e)

### Arsitektur data di klien
- **Semua data dibaca dan dihitung di perangkat.** `DataProvider` (di layout `(app)`) memegang kunci, vault yang sudah didekripsi, cache entri per bulan, dan antrean. Entri diambil per bulan lewat `GET /api/entries?from&to`, didekripsi di peramban, dan baris yang gagal autentikasi (diubah atau dipindah) dilewati, tidak pernah ditampilkan.
- **Logika murni dipisah** di `src/lib/domain/*` (tanggal, sapaan, uang/numpad, kategori, riwayat, CSV, model vault) dan diuji unit; tanpa efek samping.
- **Satu operasi per entri di antrean** (kunci `entryId`): operasi baru menggantikan yang lama. Tulis lalu hapus sebelum terkirim berakhir menjadi satu DELETE yang idempoten (404 dianggap berhasil). Operasi yang digantikan selagi permintaan berjalan tidak dihapus dari antrean (dibandingkan lewat `seq`).
- **Antrean hanya menyimpan ciphertext** (tidak ada teks polos di IndexedDB). Entri tertunda didekripsi saat aplikasi dibuka lagi untuk ditampilkan. Salinan vault juga hanya ciphertext (`kas-cache`), supaya Catat bisa dibuka saat offline.
- **Kegagalan pengiriman:** 5xx/429/jaringan = diulang dengan jeda bertambah (4 sampai 30 detik) dan saat `online`/tab aktif; 401 = berhenti, antrean disimpan; 4xx permanen (400/409/413/422) = dibuang dengan pemberitahuan agar antrean tidak macet.
- **Vault memakai kunci optimistis dengan penerapan ulang.** Perubahan ditulis sebagai fungsi (`mutator`). Bila server menjawab 409 (perangkat lain berubah lebih dulu), klien mengambil versi terbaru lalu menerapkan ulang semua perubahan yang belum tersimpan, bukan menimpa. Perubahan vault yang tertunda saat offline hanya hidup di memori (hilang bila halaman ditutup sebelum terkirim); PRD hanya mewajibkan antrean untuk transaksi.
- **Keluar menghapus data lokal** (kunci, antrean, salinan vault). Karena antrean milik akun A tidak boleh terkirim atas nama akun B, `prepareLocalFor()` membuangnya bila akun yang masuk berbeda; akun yang sama (sesi habis lalu masuk lagi) dipertahankan. Sebelum keluar, aplikasi mencoba mengirim yang tertunda dan memberi peringatan bila masih ada.

### Perilaku produk
- **Saldo bulan ini** = pemasukan dikurangi pengeluaran bulan berjalan; bawaan tersembunyi; pilihan disimpan di vault. Nominal negatif ditulis `-Rp 25.000`.
- **Tanggal:** "Hari ini", "Kemarin", dan input tanggal (maks hari ini); setelah simpan tanggal kembali ke hari ini. Masa depan ditolak di klien (server hanya memeriksa kewajaran 2000-2100).
- **Setelah simpan:** numpad kembali 0, kategori dan jenis terakhir diingat (di vault, hanya ditulis bila berubah).
- **Catatan** maksimal 200 karakter; batas 4 KB ciphertext tetap berlaku (ditolak klien sebelum dikirim).
- **Riwayat:** bulan awal dihitung dari jam perangkat saat dibuka (bukan nilai tersimpan), sehingga selalu bulan berjalan (diuji dengan jam palsu di dua bulan berbeda). Bulan berikutnya dikunci di bulan berjalan.
- **Geser untuk hapus** memakai pointer events (mouse dan sentuh) dengan ambang 96 px; geser pendek tidak menghapus; ketuk tetap membuka sheet. Hapus lewat sheet memakai konfirmasi di dalam sheet yang sama (tanpa `window.confirm`).
- **Kategori:** menghapus yang dipakai = arsip; kepemilikan "dipakai" hanya bisa diketahui di perangkat, jadi aplikasi mengunduh dan mendekripsi seluruh catatan (`fetchAll`) saat tombol Hapus dikonfirmasi. **Urutan memakai tombol naik/turun, bukan seret** (lebih mudah diakses dan diuji); seret bisa ditambahkan di Fase 6.
- **Ekspor CSV:** semua catatan diunduh sebagai ciphertext (rentang dari `GET /api/entries/bounds`, dipotong per 366 hari), didekripsi di perangkat, dan dibuat menjadi CSV dengan BOM UTF-8. Sel yang diawali `=`, `+`, `-`, `@` diberi awalan `'` (mencegah CSV injection).
- **API baru:** `GET /api/entries/bounds`, `DELETE /api/data` (hapus semua catatan, vault, pengingat, langganan; akun tetap), `DELETE /api/account` (hapus akun, cascade). Keduanya mewajibkan `{"confirm":"HAPUS"}` di badan, sesi, dan Origin. Diuji IDOR (pengguna lain utuh) dan daftar rute terkunci di tes pagar.

### Keputusan yang menyangkut bagian 7 (perlu diketahui pemilik)
- **"Lihat frasa dengan konfirmasi ulang" (PRD 8.7) TIDAK diimplementasikan.** Frasa tidak disimpan di perangkat dan `enc_key` non-extractable (PRD 7.4), jadi aplikasi tidak mampu menampilkannya lagi; menyimpannya (walau terenkripsi) melemahkan 7.4. Gantinya: **"Periksa frasa saya"**: pengguna mengetik 12 kata dan aplikasi memastikan cocok dengan akun ini (membandingkan `auth_lookup` yang disimpan di perangkat, bukan rahasia). Akun yang masuk sebelum Fase 3 perlu masuk ulang sekali agar `auth_lookup` tersimpan di perangkat.
- **`auth_lookup` kini disimpan di IndexedDB perangkat** (penanda publik; server sudah menyimpannya; bukan rahasia dan tidak membuka `enc_key`).

### Batasan yang diketahui
- **Offline hanya di layar yang sedang terbuka.** Halaman dirender dinamis (nonce CSP), sehingga berpindah tab saat offline butuh jaringan (peramban menampilkan halaman galat); mencatat di layar Catat yang sudah terbuka berfungsi, dan salinan vault terenkripsi memungkinkan Catat dibuka bila datanya sempat dimuat. Memasang cache halaman lewat service worker ditunda (Fase 6).
- **`next-pwa` memuat ulang halaman saat kembali daring secara bawaan; dimatikan (`reloadOnOnline: false`)** agar isian form tidak hilang. Antrean mengirim ulang sendiri.
- **JS awal belum diukur** terhadap anggaran 150 KB gzip (Fase 6b). Total semua chunk statis ±320 KB gzip termasuk polyfill yang tidak dimuat peramban modern.
- Target bulanan dan peringatan (Fase 4), pengingat (Fase 5): belum ada bagian di Profil.

### Tes
- Unit: logika domain (sapaan di semua batas jam, tanggal/bulan, numpad, kategori, riwayat, CSV, vault), antrean offline dengan `fake-indexeddb` (offline lalu daring tanpa duplikat, kirim ulang, penggantian operasi, 401/5xx/4xx).
- Integrasi Postgres: bounds, hapus semua data, hapus akun (cascade, pengguna lain utuh, Origin, konfirmasi).
- Playwright (`tests/e2e/core.spec.ts`, 12 tes): semua alur 8.2, 8.3, 8.4, 8.7, 8.8, sapaan dengan jam palsu, pagar "tanpa dialog bawaan dan tanpa kesalahan konsol", dan tes properti basis data tanpa teks terbaca.

## Fase 4 (4a Ringkasan dan chart, 4b Target dan peringatan)

Cabang ini ditumpuk di atas `feat/fase-3-fitur-inti` (belum digabung saat dikerjakan); gabungkan Fase 3 lebih dulu.

### Chart (4a)
- **SVG buatan sendiri, tanpa library** (D5): donat, batang harian, dan batang berpasangan 6 bulan. Seluruh chunk halaman Ringkasan (chart + logika halaman) **5,4 KB gzip**, jauh di bawah anggaran 30 KB; `scripts/check-budget.mjs` memeriksanya di CI setelah build.
- **Tidak mengandalkan warna saja:** setiap irisan/batang memakai kelas `dc-ch-<warna>` (isi pastel + garis tepi 1,5 px berwarna gelap dari token, PRD 9.1); donat punya daftar teks (nama, nominal, persen); batang harian dan 6 bulan punya tabel tersembunyi (`dc-sr-only`) dan `aria-label` berisi ringkasan; diuji di Playwright (lebar garis tepi terhitung 1,5 px, garis tidak sama dengan isi).
- **Donat:** 5 teratas + irisan gabungan. **Irisan gabungan diberi nama "Kategori lain", bukan "Lainnya"** (PRD menyebut "Lainnya"), karena "Lainnya" juga nama kategori bawaan dan dua baris bernama sama membingungkan. Persen dibulatkan dengan metode sisa terbesar sehingga jumlahnya selalu tepat 100. Satu kategori = cincin penuh. Ketuk irisan atau baris membuka Riwayat dengan `?bulan=&tipe=out&kategori=` (Riwayat membaca parameter itu; tanpa parameter tetap bulan berjalan).
- **Kalimat "paling boros"** dihitung dari data (kategori pengeluaran terbesar, nominal, persen) dan hilang bila belum ada pengeluaran; kata-kata tetap lama di kode (Rp 50.000) sudah tidak ada.
- **Batang harian:** rata-rata harian = total / hari yang sudah berjalan (bulan berjalan: tanggal hari ini; bulan lalu: semua hari; bulan depan: 0). Garis jatah harian = target / jumlah hari dalam bulan, hanya bila ada target total.
- **Ringkasan memakai navigasi bulan** (seperti Riwayat), tidak hanya bulan ini; 6 bulan perbandingan berakhir di bulan yang dipilih. Saklar sembunyikan menyembunyikan tiga angka kartu (pemasukan, pengeluaran, saldo); angka pada donat tetap tampil.
- Semua hitungan murni di `src/lib/domain/summary.ts` dan menerima "sekarang" dari pemanggil (mudah diuji dengan jam palsu).

### Target (4b)
- **Penyimpanan:** vault mendapat `target` (0 = tanpa target; berlaku setiap bulan sampai diubah), `catTargets` (opsional per kategori pengeluaran), dan `alerts` (bulan -> kunci peringatan yang sudah tampil; hanya 4 bulan terakhir disimpan). `normalizeVault` membersihkan nilai rusak. Vault lama tanpa field ini tetap terbaca (bawaan 0).
- **Kartu target:** terpakai/target, `<progress>` (aksesibel), persen, sisa atau lewat, sisa hari (termasuk hari ini), **jatah harian tersisa = (target - terpakai) / sisa hari** (dibulatkan ke bawah, tidak pernah negatif), dan **perkiraan akhir bulan = terpakai / hari berjalan x hari dalam bulan, mulai hari ke-5 dan hanya bulan berjalan**. Warna lembut: lavender, mentega (80%), persik (lewat); tidak ada merah menyala.
- **Target per kategori** ditampilkan sebagai progres terpisah dan memperingatkan sendiri (kunci `c:<id>:80|100`, kalimat diberi nama kategori). Bila hanya target kategori yang diisi (total 0), kartu hanya menampilkan baris kategori.
- **Peringatan** muncul di dalam aplikasi, di toast yang sama dengan "Tersimpan" (supaya Urungkan tetap ada; durasi 8 detik bila ada peringatan), tepat setelah menyimpan pengeluaran di bulan berjalan: 80% "Hampir sampai target: sisa Rp X"; 100% "Target terlewati Rp X" (tepat 100% = "Pengeluaran tepat di target"); satu catatan lembut bila perkiraan akhir bulan melampaui target (hanya bila tidak ada peringatan ambang pada simpan itu, sekali per bulan). **Sekali per ambang per bulan** lewat penanda di vault, jadi muat ulang atau perangkat lain tidak mengulang. Melompati dua ambang sekaligus menampilkan hanya yang tertinggi (keduanya ditandai). Peringatan hanya dari simpan baru, tidak dari mengubah atau menghapus catatan.
- Pergantian bulan: target tetap, penanda dikunci per bulan sehingga bulan baru memperingatkan lagi (diuji dengan jam palsu lintas bulan).
- Target diatur di Profil > Target (satu angka + daftar per kategori yang bisa dibuka); progres juga tampil di kartu saldo halaman Catat.

### Tes
- Unit (`tests/unit/summary.test.ts`, 30 tes): bulan kosong, satu kategori, 5 + gabungan, seri, kategori tak dikenal, Februari kabisat, hari berjalan di sekitar tengah malam (zona waktu lokal), bulan lalu/depan, pergantian tahun pada 6 bulan, target 0/kosong/negatif, hari pertama dan terakhir, terlewati, perkiraan sebelum dan sesudah hari ke-5, ambang tepat 79,99/80/100%, sekali per bulan, melompati ambang, per kategori, pergantian bulan, nada tidak menghakimi, pembersihan vault.
- Playwright (`tests/e2e/ringkasan.spec.ts`, 4 tes): bulan kosong, angka dan padanan teks chart (donat, harian, 6 bulan, garis tepi, tautan ke Riwayat), kartu target dengan hitungan nyata dan alur peringatan lintas muat ulang dan lintas bulan, tanpa target dan target per kategori. Suite penuh 25 tes, dijalankan berulang tanpa kegagalan.
- Pagar baru: `npm run budget` (anggaran bobot chart) di CI.

### Batasan
- Perkiraan akhir bulan memakai rata-rata sederhana (tanpa memperhitungkan pola mingguan atau tagihan di awal bulan); dengan itu catatan lembut bisa muncul lebih awal pada bulan dengan tagihan besar di tanggal-tanggal awal. Itu sebabnya hanya satu kali per bulan dan bernada lembut.
- Ringkasan memuat 6 bulan sekaligus (6 permintaan GET kecil); ini cukup untuk catatan harian. Pengambilan satu permintaan per rentang bisa dipertimbangkan di Fase 6.
- Peringatan hanya dihitung dari entri yang sudah termuat di perangkat (bulan berjalan dimuat saat Catat dibuka); jika bulan itu belum termuat (jaringan gagal), peringatan dilewati, bukan salah.

## Fase 5 (5a Web Push dan pengaturan, 5b penjadwal)

Cabang ini ditumpuk di atas Fase 4 (`feat/fase-4-ringkasan-target`, belum digabung saat dikerjakan).

### Teknologi dan keamanan
- **Pustaka `web-push`** untuk VAPID dan enkripsi muatan (tidak ada kripto buatan sendiri). Kunci VAPID hanya dari `.env` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`); kunci privat tidak pernah dikirim ke klien atau dicetak di log; `scripts/vapid-keys.mjs` membuatnya.
- **Anti SSRF:** alamat langganan harus `https`, tanpa kredensial, port 443, dan host layanan push resmi (`fcm.googleapis.com`/`*.googleapis.com`, `*.push.services.mozilla.com`, `*.push.apple.com`, `*.notify.windows.com`). Tanpa ini pengguna bisa menyuruh server mengirim POST ke alamat internal. Diuji dengan puluhan alamat berbahaya (metadata cloud, localhost, userinfo, port, host menyerupai).
- Kunci langganan (`p256dh`, `auth`) divalidasi panjangnya (65 dan 16 byte), tidak pernah dikembalikan oleh API, dan maksimal 10 perangkat per akun.
- **Alamat push yang sama dari akun lain = 409** (RLS menyembunyikan baris; tanpa kebocoran). Klien yang menerima 409 membatalkan langganan lama dan membuat yang baru (kasus dua akun di satu peramban).
- **Tombol "Kirim tes"**: 5 per menit per pengguna, hanya ke perangkat milik sendiri, muatan tes konstan.

### Penjadwal (aturan PRD 10)
- Berjalan di dalam proses lewat `instrumentation.ts` (runtime Node), ticker tiap menit, satu per proses, tick pertama segera setelah mulai. Hanya aktif bila DB dan kunci VAPID ada (log `scheduler_started` atau `scheduler_disabled`).
- Seluruh akses lintas pengguna lewat fungsi SQL sempit dari Fase 1 (`reminders_due`, `reminder_mark_sent`, `push_subscription_ok`, `push_subscription_delete`); tidak ada akses tabel penuh. Jendela 30 menit, bitmask hari, zona waktu pengguna, dan "lewati bila sudah ada entri hari ini" dipaksa di SQL.
- **Klaim atomik SEBELUM mengirim** (`last_sent_on`): menjamin paling banyak sekali per hari walau restart atau dua instance (diuji paralel). Konsekuensinya: bila layanan push gagal sementara, pengingat hari itu tidak diulang. Dipilih karena PRD menekankan "sekali per hari" dan "restart tidak mengirim ganda" di atas keandalan pengiriman.
- 404/410 = langganan dihapus; 5xx/jaringan = dicatat gagal (langganan dipertahankan); sukses mencatat `last_ok_at`. Satu pengiriman yang gagal tidak menghentikan yang lain. Log hanya nama kejadian dan kode status.
- **Muatan notifikasi konstan dan umum** (`src/lib/push/payload.ts`): tanpa angka, nama, nominal, atau kategori. Diuji dengan pengguna yang punya entri, vault berisi nama, dan memastikan muatan sama persis dengan konstanta tanpa digit.
- TTL pesan 30 menit (pengingat basi tidak berguna).
- Jam dinding palsu diuji lewat parameter `now` (tick menerima waktu); karena klaim di DB dibatasi ±1 hari dari jam DB asli, tes memakai tanggal UTC asli dengan jam dipalsukan, dan tidak bisa mengklaim hari yang jauh (sekaligus pengaman terhadap penyalahgunaan).

### Klien
- **Izin hanya diminta setelah mengetuk "Aktifkan pengingat"**, setelah penjelasan tampil (diuji: nol panggilan `requestPermission` saat halaman dibuka). Ditolak = instruksi mengaktifkan ulang lewat pengaturan situs, tanpa tombol aktifkan.
- Pengaturan: nyala/mati, jam (bawaan 20:00), tujuh chip hari (bitmask Sen..Min), zona waktu perangkat (disimpan ke `users.tz`), Kirim tes, Matikan di perangkat ini (hapus langganan; bila itu perangkat terakhir, pengingat dimatikan), daftar perangkat.
- **Penjelasan batas di UI** (PRD 10): iOS hanya bila dipasang ke layar utama (iOS 16.4+) dengan petunjuk memasang bila belum; lewat layanan push Google/Apple (muatan terenkripsi standar Web Push, isi tetap umum); bisa tertunda atau ditahan hemat daya; bukan jaminan ke menit.
- **Service worker tambahan** `worker/index.ts` (digabung `next-pwa` lewat `customWorkerSrc`, hasil build `public/worker-*.js` di-ignore git/docker): menampilkan notifikasi (`tag` tetap supaya tidak menumpuk), membuka/fokus aplikasi saat diketuk, hanya mengikuti URL relatif.
- Kuncinya publik VAPID dikirim lewat `GET /api/reminder` (butuh sesi).

### Batasan dan hal yang perlu diketahui
- **Uji pengiriman nyata hanya bisa oleh pemilik** (Android dan iPhone, langkah di DEPLOY.md bagian 13). Tes otomatis memalsukan `PushManager` di peramban dan memakai mode `PUSH_FAKE=1` di server (tidak menghubungi layanan push mana pun); mode itu tidak boleh diaktifkan di produksi. Penjadwal, jendela waktu, dan penanganan 404/410 diuji lengkap terhadap Postgres sungguhan dengan pengirim palsu.
- Chromium tanpa kepala melaporkan izin notifikasi "denied" walau diberi izin; tes memalsukan statusnya.
- Penjadwal satu instance dalam proses (PRD 4: satu kontainer). Bila nanti ada beberapa instance, klaim atomik tetap mencegah ganda.
- Jendela yang melewati tengah malam (mis. 23:50) tidak dilanjutkan ke hari berikutnya (keputusan Fase 1).
- Zona waktu dikirim dari perangkat saat menyimpan pengaturan; bila pengguna pindah zona, buka Profil dan simpan lagi.

### Tes
- Integrasi Postgres: `tests/db/push.test.ts` (14 tes: otentikasi, Origin, anti SSRF, idempoten, batas, IDOR antar akun, validasi pengaturan, tombol tes dengan 410/404/500, batas laju, 503) dan `tests/db/scheduler.test.ts` (13 tes dengan jam palsu: sekali sehari, restart, dua instance paralel, hari berikutnya, lewati bila ada entri, terlambat >30 menit, batas 29 dan 30 menit, bitmask hari, zona waktu, banyak perangkat, 404/410/5xx, pengirim melempar galat, muatan tanpa data, zona rusak).
- Playwright `tests/e2e/reminder.spec.ts` (4 tes): penjelasan, izin hanya setelah ketukan, aktifkan, ubah jam dan hari, nyala/mati, tes, matikan; izin ditolak; iPhone belum dipasang; langganan lewat API (alamat tidak resmi 400, akun lain 409).

## Fase 6 (6a konsistensi dan gerak, 6b aksesibilitas dan kinerja) + perbaikan pipeline

Cabang ditumpuk di atas Fase 5 (`feat/fase-5-pengingat`).

### Perbaikan pipeline CI (e2e gagal di runner Linux/UTC)
- Tiga tes e2e gagal di CI tetapi lulus di mesin pemilik (zona waktu WIB): **sapaan menurut jam**, **pengingat**, dan **target**. Penyebab sebenarnya: tes memakai zona waktu mesin. Runner CI berjalan di UTC, jadi (1) tes pengingat memeriksa zona perangkat berformat `Benua/Kota` padahal peramban melaporkan `UTC`; (2) tanggal "kemarin", jam palsu, dan batas hari dihitung di Node dengan zona mesin sementara peramban memakai zona lain.
- Perbaikan: semua konteks Playwright dikunci ke `Asia/Jakarta` dan `id-ID` (`ctxDefaults`), dan instan jam palsu dibuat lewat `at(tahun, bulan, tanggal, jam)` (waktu dinding Jakarta, tidak bergantung zona mesin). Hasilnya diverifikasi dengan **menjalankan seluruh e2e di kontainer Linux resmi Playwright dengan `TZ=UTC`** (mereplikasi runner CI): termasuk variasi `E2E_TZ=UTC` (zona peramban UTC), semuanya hijau kecuali dua temuan nyata di bawah yang sudah diperbaiki.
- Temuan nyata yang terungkap saat mereplikasi: tombol irisan donat tertutup elemen teks di tengah (`pointer-events: none` pada teks chart).

### 6a Konsistensi, gerak, keadaan kosong dan galat
- **Pemindai token** `scripts/check-tokens.mjs` (`npm run tokens`, di CI dan tes pagar): CSS/TSX di luar `tokens.css` tidak boleh memuat warna heksa/`rgb()`/nama warna, angka berunit (px, rem, ms, s), atau `font-size` selain `var(--fs-*)`; pengecualian eksplisit lewat komentar `token-ok` (mis. `themeColor` metadata dan offset gestur saat runtime). Pelanggaran yang ditemukan dan diperbaiki: tinggi skeleton (kini token `--skel-*` lewat prop `size`), `outline-offset`, ukuran sr-only, durasi shimmer, durasi gerak-berkurang. Pemindai diuji dengan pelanggaran sengaja (gagal sebagaimana mestinya).
- **Gerak**: transisi 150-250 ms `ease-out` dari token; `prefers-reduced-motion` mematikan transisi dan animasi (diuji dengan dua konteks Playwright, durasi terhitung dibaca dari browser). **Animasi memudar di seluruh halaman sempat saya tambahkan lalu dibuang**: animasi opasitas dari 0 membuat Chromium tidak melaporkan FCP/LCP sama sekali (LCP terbaca 0) dan membuat axe membaca kontras palsu saat memudar.
- **Keadaan galat ramah**: `error.tsx` (tampilan dimuat malas), `not-found.tsx`, dan kartu "Catatan belum bisa dimuat... data Anda aman" dengan tombol Coba lagi saat pemuatan bulan gagal (Riwayat dan Ringkasan). Keadaan kosong yang sudah ada tetap (Catat, Riwayat, Ringkasan).
- `viewport.interactiveWidget = "resizes-content"` (papan ketik mengecilkan area tampil, tidak menutupi isian); zoom tetap diizinkan.

### 6b Aksesibilitas (axe)
- `tests/e2e/a11y.spec.ts` memindai dengan `@axe-core/playwright` (WCAG 2.0/2.1/2.2 A dan AA): halaman masuk dan daftar (semua langkah), 404, Catat (kosong, dengan toast, dengan daftar), sheet (kategori baru, ubah catatan, konfirmasi hapus, periksa frasa, zona berbahaya, ubah kategori), Riwayat (dengan data dan tanpa hasil), Ringkasan (semua chart dan target, bulan kosong), Profil (termasuk pengingat), Kategori, dan keadaan galat muat. Hasil: **nol pelanggaran WCAG A/AA** (lebih ketat dari gerbang PRD "tanpa pelanggaran serius"), ditambah tidak ada pelanggaran serius/kritis pada aturan praktik baik.
- Temuan axe yang diperbaiki: **donat memuat tautan di dalam `role="img"`** (`nested-interactive`, serius). Irisan kini bisa diketuk tetapi bukan kontrol fokus; pengguna papan ketik dan pembaca layar memakai daftar tautan di bawah chart.

### 6b Kinerja (PRD 9.2)
Diukur di Playwright pada **ponsel kelas menengah** (profil Pixel 5, 393x727), jaringan "4G lambat" (1,6 Mbps, RTT 150 ms), CPU 4x lebih lambat, tanpa cache dan tanpa service worker (muat pertama pengunjung baru). Berat JS = byte isi terkompresi dari server (tanpa header HTTP), diukur sebelum menggulir; CLS diukur sampai halaman digulir habis. Anggaran: LCP <= 2,5 dtk, CLS <= 0,1, JS awal <= 150 KiB gzip.

| Halaman | LCP | CLS | JS awal (gzip) |
| --- | --- | --- | --- |
| /masuk | ±0,55 dtk | 0 | 139 KiB |
| Catat (/) | ±1,8 dtk | 0 | 148,7 KiB |
| Ringkasan | ±2,1 dtk | 0 | 149,6 KiB |
| Riwayat | ±1,8 dtk | 0 | 147,7 KiB |
| Profil | ±1,9 dtk | 0 | 149,4 KiB |

Kerangka (React + router Next) sudah ±128 KiB; sisa anggaran untuk kode aplikasi hanya ±20 KiB, jadi margin tipis. Yang dilakukan untuk masuk anggaran:
- Daftar kata BIP-39 (±12 KiB) dimuat malas (saat kolom frasa difokuskan atau saat daftar/periksa frasa), dipisah ke `phrase-lite.ts`.
- Pendaftaran service worker sendiri (`PwaRegister`, setelah `load`) dan **entri `sw-entry.js` bawaan next-pwa dibuang dari bundel utama** (workbox-window ±2 KiB, ikut walau `register: false`); pembangunan `sw.js` tidak terpengaruh.
- Kode yang tidak dibutuhkan di muatan awal dimuat malas: sheet ubah catatan, form kategori, antrean offline dan pengirimnya (hanya dimuat bila ada operasi tertunda, dengan petunjuk di `localStorage`), perhitungan peringatan target (hanya bila ada target), tampilan galat, kartu galat muat.
- Chart harian dan 6 bulan, serta pengaturan Pengingat dan kartu Data di Profil, dimuat saat **masuk area tampil** (IntersectionObserver) dengan tempat bertinggi token agar tata letak tidak bergeser (CLS tetap 0 saat digulir). Ringkasan memuat 6 bulan dengan **satu** permintaan (bukan enam).
- Halaman Ringkasan/Profil: deret harian dan perbandingan bulan dipindah ke `summary-series.ts` yang dimuat bersama chartnya.
- Dua catatan jujur: (1) pengukuran memakai profil ponsel; di layar desktop lebar bagian di bawah layar lebih dulu masuk tampilan dan berat awal sedikit lebih besar. (2) Anggaran ini rapuh terhadap penambahan fitur: tiap tambahan beberapa KiB di route Catat/Ringkasan/Profil akan melanggarnya; `npm run test:e2e -- pwa` menjaganya.

### PWA dan Lighthouse
- **Lighthouse versi 12 ke atas tidak lagi punya kategori PWA** (dihapus), jadi gerbang "Lighthouse PWA dapat dipasang" dipenuhi dengan pemeriksaan kelayakan pasang langsung dari Chromium (`Page.getInstallabilityErrors` lewat CDP, hasil harus kosong) plus verifikasi manifest (nama, `id`, `scope`, `lang`, `display: standalone`, ikon 192 dan 512 benar-benar ada, tema = latar, viewport bisa di-zoom). Manifest dirapikan (`id`, `scope`, `lang`, `description`, `categories`, warna sesuai token).

### Temuan keamanan: service worker menyimpan data pengguna (diperbaiki)
- Konfigurasi bawaan `next-pwa` men-cache **semua** GET `/api/*` (24 jam), halaman, payload RSC, dan URL awal. Itu berisi data khusus pengguna (ciphertext, id pengguna, daftar perangkat, endpoint push) yang akan tertinggal di perangkat setelah keluar dan bisa terbaca akun lain di peramban yang sama atau disajikan basi.
- Perbaikan: `runtimeCaching` diganti total (`extendDefaultRuntimeCaching: false`, `cacheStartUrl: false`, `dynamicStartUrl: false`) hanya untuk aset statis (`/_next/static/` dan gambar/font); jaring pengaman `wipeLocal()` menghapus semua cache selain aset statis saat keluar. Diuji: isi `sw.js` tidak memuat aturan `apis`/`pages`/`start-url`, dan setelah menjelajah dan keluar, Cache Storage hanya berisi aset statis (tidak ada URL `/api/` maupun halaman).
- Konsekuensi: tidak ada cache halaman offline. Batasan offline Fase 3 tetap: mencatat di layar yang sedang terbuka berfungsi; memuat halaman baru saat offline butuh jaringan. Cache halaman lewat service worker sengaja **tidak** dibuat karena risikonya di atas (halaman dinamis berisi sesi dan nonce CSP).

### Tes baru
`tests/e2e/a11y.spec.ts` (3), `tests/e2e/pwa.spec.ts` (6: installability, cache SW, gerak, 3 pengukuran kinerja), pemindai token di tes pagar. Total e2e 38, unit 109, db 115.

## Perbaikan produksi: impor web-push (Fase 5)
- **Akar masalah:** `web-push` 4.x hanya ESM dengan ekspor bernama dan tanpa `default export`. `import webpush from "web-push"` bernilai `undefined` di build standalone, sehingga `setVapidDetails` melempar `TypeError` saat penjadwal dimulai (hanya bila `VAPID_*` terisi). Galat itu lolos dari `register()` di `instrumentation.ts` dan mematikan seluruh server (healthz 500, deploy kembali ke versi lama). Tes sebelumnya memakai `PUSH_FAKE=1`, jadi jalur pengirim nyata tidak pernah dijalankan.
- **Perbaikan:** `import * as ns` plus interop `ns.default ?? ns` di `sender.ts`; `web-push` tetap di `serverExternalPackages` dan terbukti ikut terlacak di `.next/standalone/node_modules`.
- **Pagar:** galat di penjadwal tidak boleh menjatuhkan server (`instrumentation.ts` dan `startTicker` memakai try/catch dan mencatat `error` `where: scheduler_start`); tes unit `tests/unit/sender.test.ts` (pengirim nyata, kunci dibuat saat tes, penerima palsu); `scripts/smoke.sh` memakai pasangan VAPID valid (bukan `PUSH_FAKE`) dan mewajibkan `scheduler_started` di log; `remote-deploy.sh` mencetak `docker logs --tail 80` sebelum rollback.

## Perbaikan e2e flaky: jam palsu 1970 (CI)
- Tes "tanpa target (0)" gagal sesekali di runner CI: konsol mencatat 400 dari `GET /api/entries?from=1970-01-01&to=1970-01-31`. Direproduksi di kontainer Linux/UTC (2 dari 4 ulangan gagal). Penyebabnya artefak tes: `page.clock.setFixedTime` sesekali membiarkan sebuah dokumen membaca jam 0 sebelum jam palsu aktif, sehingga aplikasi meminta bulan 1970 (di luar batas yang diterima server). Bukan galat aplikasi.
- Perbaikan: helper `fixClock` (`tests/e2e/helpers.ts`) membekukan `Date` lewat skrip init sejak awal tiap dokumen. Setelah itu 8/8 ulangan lulus dan seluruh e2e 37 lulus di Linux/UTC.

## Perbaikan UI/UX di HP (cabang `feat/ui-mobile-polish`, dari hasil pakai Chrome Android)
- **Font (akar masalah):** `next/font` sudah dipakai dan di-host sendiri, tetapi variabelnya (`--font-inter`) dipasang di `<body>` sedangkan token `--font-sans` dideklarasikan di `:root`. `var()` di `:root` tidak melihat variabel milik `<body>`, jadi `font-family` tidak valid dan seluruh teks jatuh ke serif bawaan. Perbaikan: variabel dipasang di `<html>`. Font diganti ke Plus Jakarta Sans (heading dan isi; Space Mono tetap untuk kolom frasa). Token tipografi baru: `--fw-*` (bobot), `--lh-*` (tinggi baris); semua `font-weight` literal diganti token. Angka tetap `tabular-nums`. Tes `layout.spec.ts` memeriksa font termuat.
- **Overflow di Ringkasan (akar masalah):** bukan donat. Sumbernya tabel data tersembunyi (`<table class="dc-sr-only">`) di chart harian dan 6 bulan: tabel tidak patuh `width: 1px`, jadi melebar 444 px di viewport 360. Perbaikan: tabel dibungkus `div.dc-sr-only`. Pengaman tambahan: `min-width: 0` di wadah, `overflow-x: clip` di `.dc-app`, donat `max-width` token 17,5 rem dan di tengah. Tes baru memeriksa `scrollWidth <= clientWidth` di 360 dan 390 px untuk Catat, Ringkasan, Riwayat, Profil, Kategori (dengan data nominal besar dan catatan panjang, setelah semua chart tergambar) dan menyebut elemen penyebab di pesan galat.
- **Spasi:** skala 4/8/12/16/24/32 sudah ada; ditambah token ritme (`--gap-page` 24, `--gap-section` 12, jarak atas judul bagian lebih besar dari jarak bawah). Komponen `Section` (judul + isi) dipakai di Profil, Catat, Kategori; `.dc-page-header` untuk judul halaman. Padding atas/kiri/kanan/bawah menghormati `env(safe-area-inset-*)`. Tinggi penahan chart dan bagian Profil dikoreksi ke tinggi isi sebenarnya (sebelumnya ada ruang kosong 100+ px).
- **BackButton** (chevron SVG + label, pil, 44 px, fokus jelas) dan kelas `.dc-link` (warna aksen, tanpa garis bawah bawaan) untuk tautan teks.
- **Chip kategori:** tanpa bilah gulir, snap, gradien pemudar di kanan hanya bila masih ada chip tersembunyi, chip aktif otomatis tergulir ke tengah baris (hanya baris, bukan halaman). Tombol "+" sudah ada.
- **Tanggal:** chip Hari ini / Kemarin / "Pilih tanggal" (ikon kalender); `showPicker()` pada input tersembunyi (fallback `focus()`); tanggal terpilih tampil di chip ("12 Nov 2026"). Input tetap di DOM dan berlabel.
- **Kategori:** tiap baris = nama + panah naik/turun + tombol "…" yang membuka sheet aksi (Ubah, Arsipkan/Aktifkan, Hapus berwarna bahaya dan tetap konfirmasi). Kategori bawaan hanya menawarkan Ubah. Tes e2e disesuaikan (klik "…" dulu).
- **Pengingat tanpa VAPID:** bukan kartu kuning lagi; hanya satu kalimat netral dan semua kontrol disembunyikan.
- Juga dirapikan: teks tengah donat tidak lagi menyentuh cincin; label sumbu "30" dan "31" tidak bertumpuk.
- Anggaran kinerja tetap lulus (Pixel 5, 4G lambat, CPU 4x): JS awal 149,7 KiB maksimum (batas 150; tipis seperti sebelumnya), LCP Ringkasan ±2,2 dtk, CLS 0.

## Fitur Langganan (cabang `feat/langganan`, dari `feat/ui-mobile-polish`)
- **Tujuan:** menyimpan daftar langganan (nama, nominal, bulanan/tahunan, tanggal tagih, status Aktif/Berhenti) supaya data bulanan otomatis ikut terpotong. PRD tidak membahas fitur ini; tidak menyentuh bagian 6, 7, 11.
- **Penyimpanan:** di dalam vault terenkripsi (`vault.subs`, maks 60), jadi tanpa migrasi DB dan tetap E2EE. Auth/E2EE tidak diubah.
- **Tagihan dihitung, bukan disimpan:** tagihan yang sudah jatuh tempo (<= hari ini) disuntik sebagai entri keluar virtual (`sub:<id>:<tanggal>`) di `view()` store, sehingga saldo, Ringkasan, donat, target, dan Riwayat ikut berubah. Saldo boleh minus dan tampil minus. Yang akan datang ditampilkan terpisah ("Langganan akan datang", "sisa") dan belum memotong saldo. Tanggal 29-31 dijepit ke akhir bulan.
- **Ubah nominal** pada langganan berjalan = tutup yang lama (sampai kemarin) + buat baru mulai hari ini, supaya riwayat lama tidak berubah. "Langganan lagi" = salinan baru mulai hari ini. Berhenti = status Berhenti (tanpa jeda).
- **Posisi:** tab ke-5 "Langganan" di navigasi bawah, ditambah satu baris ringkas di Catat dan Ringkasan. Baris langganan di Riwayat menaut ke halaman Langganan dan tidak bisa digeser-hapus. Halaman Langganan tidak ikut preferensi sembunyikan saldo.
- **Anggaran JS (PRD 9.2):** fitur menambah kode di bundel awal, jadi dipisah supaya tetap <= 150 KiB: `SwipeRow`, `subscriptions-view`, `categories-edit`, `dates-day` jadi modul terpisah; form Langganan dimuat malas; validasi ikon vault disederhanakan (teks non-ASCII pendek). Margin tersisa tipis (Ringkasan ~150 B, Profil ~370 B, Catat ~620 B dari 153600 B). Gerbang tidak dilonggarkan. Fitur berikutnya yang menambah JS awal harus memisahkan kode lagi.
