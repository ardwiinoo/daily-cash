# DEPLOY Kas Harian v2 (VPS)

Langkah bertanda **[PEMILIK]** dikerjakan oleh pemilik VPS. Agen tidak punya akses ke VPS, Supabase, atau Vercel.
Kerjakan berurutan. Setiap langkah punya cara cek singkat.

> Pola CI/deploy mengikuti proyek Tunas (`ardwiinoo/tunas`, `.github/workflows/deploy.yml`).

**Aturan:** jangan tempel kata sandi, `.env`, atau kunci ke obrolan, PR, atau log. Versi Vercel/Supabase yang sedang berjalan **tidak disentuh** di fase ini.

Gambaran:

```
Internet ──► Caddy (host :443) ──► kontainer kas-harian-app-1 (127.0.0.1:3003)
                                         │ jaringan Docker "appnet"
                                         ▼
                                   Postgres (kontainer yang sudah ada), database dailycash
```

Isi di tempat: `/srv/kas/` berisi `.env` (chmod 600), `repo/` (checkout publik), `remote-deploy.sh` (salinan skrip), `.last_good_tag`.

---

## 1. [PEMILIK] DNS

1. Di Cloudflare tambah rekaman **A**: nama `kas` (menjadi `kas.ardwiinoo.my.id`) ke IP VPS.
2. Status proxy: **DNS only** (awan abu-abu), seperti Tunas.

Cek: `dig +short kas.ardwiinoo.my.id` mengembalikan IP VPS.

## 2. [PEMILIK] Database dan role di Postgres

Versi Postgres minimal 15 (memakai `gen_random_uuid()` dan perilaku skema `public` yang baru). Cek: `docker exec <kontainer-postgres> postgres --version`.

Masuk sebagai superuser. Kata sandi diketik **interaktif** lewat `\password` supaya tidak masuk riwayat shell:

```bash
docker exec -it <kontainer-postgres> psql -U postgres
```

```sql
-- Role migrasi: pemilik tabel. Hanya dipakai kontainer migrasi.
CREATE ROLE dailycash_migrate LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
-- Role aplikasi: bukan pemilik, tanpa BYPASSRLS, tanpa hak membuat role/database.
-- Nama harus persis dailycash_app (dirujuk migrasi).
CREATE ROLE dailycash_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
\password dailycash_migrate
\password dailycash_app

CREATE DATABASE dailycash OWNER dailycash_migrate;
REVOKE CONNECT ON DATABASE dailycash FROM PUBLIC;
GRANT CONNECT ON DATABASE dailycash TO dailycash_app;
```

Gunakan kata sandi acak panjang (mis. `openssl rand -base64 32`), simpan di pengelola kata sandi.

Cek:

```sql
SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname LIKE 'dailycash_%';
-- semua kolom boolean harus f
```

Migrasi menolak berjalan bila `dailycash_app` terlalu berhak atau belum ada.

## 3. [PEMILIK] Jaringan Docker `appnet`

Aplikasi dan Postgres harus satu jaringan bernama `appnet`.

```bash
docker network ls | grep appnet                       # sudah ada?
docker network inspect appnet --format '{{range .Containers}}{{.Name}} {{end}}'   # Postgres ada di daftar?
```

- Bila `appnet` belum ada: `docker network create appnet`, lalu sambungkan Postgres: `docker network connect appnet <kontainer-postgres>`.
- Bila jaringan Postgres kamu bernama lain, ganti `appnet` di `deploy/docker-compose.yml` (di cabang repo) dan beri tahu agen.

Nama host Postgres di `DATABASE_URL` = nama kontainer Postgres di jaringan itu.

## 4. [PEMILIK] Folder, checkout, dan `.env`

```bash
sudo mkdir -p /srv/kas && sudo chown "$USER": /srv/kas
cd /srv/kas
git clone https://github.com/ardwiinoo/daily-cash.git repo
cp repo/.env.example .env      # berkas contoh ada di git (nilai kosong)
chmod 600 .env
$EDITOR .env
```

Isi `.env` (nilai tidak boleh masuk git):

| Variabel | Isi |
| --- | --- |
| `DATABASE_URL` | `postgres://dailycash_app:<sandi>@<host-postgres>:5432/dailycash` |
| `MIGRATE_DATABASE_URL` | `postgres://dailycash_migrate:<sandi>@<host-postgres>:5432/dailycash` |
| `APP_ORIGIN` | `https://kas.ardwiinoo.my.id` |
| `SESSION_PEPPER`, `LEGACY_PEPPER` | `openssl rand -base64 48` (masing-masing). Dipakai Fase 2 dan 7. |
| `VAPID_*` | kosongkan sampai Fase 5 |

Karakter khusus dalam kata sandi harus di-URL-encode. Compose memberi `MIGRATE_DATABASE_URL` **hanya** ke kontainer migrasi; aplikasi tidak pernah menerimanya.

## 5. [PEMILIK] Akses ke image GHCR

Pilih salah satu:

- **Paket publik** (paling mudah, image tidak berisi rahasia): di GitHub, Packages → `daily-cash` dan `daily-cash-migrate` → Package settings → Change visibility → Public. Muncul setelah deploy/CI pertama di `main` mendorong image.
- **Paket privat**: buat token (classic) dengan hanya `read:packages`, lalu di VPS `docker login ghcr.io -u <user>` (ketik token saat diminta).

## 6. [PEMILIK] Kunci SSH deploy dan secrets GitHub

Pola mengikuti `deploy.yml` proyek Tunas: secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, variabel (vars) `APP_DIR`, dan `appleboy/ssh-action@v1.2.5`. Nama lain tidak dipakai.

1. Di laptop: `ssh-keygen -t ed25519 -f kas-deploy -C "kas-deploy ci" -N ""` (kunci khusus deploy, jangan dipakai untuk hal lain).
2. Di VPS: tambahkan kunci **publik** ke `~/.ssh/authorized_keys` user deploy. User itu harus boleh menjalankan `docker` dan menulis `APP_DIR` (mis. `/srv/kas`, lihat langkah 4).
3. Salin skrip deploy ke `APP_DIR` (di luar checkout git, supaya perubahan di repo tidak otomatis mengubah apa yang dijalankan CI dengan kunci ini; salin ulang manual bila skrip berubah):

   ```bash
   cp /srv/kas/repo/deploy/remote-deploy.sh /srv/kas/remote-deploy.sh
   chmod 755 /srv/kas/remote-deploy.sh
   ```

4. Di GitHub repo `daily-cash` → Settings → Secrets and variables → Actions:
   - Secrets: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (isi **kunci privat** `kas-deploy`; setelah itu hapus berkas di laptop atau simpan di pengelola kata sandi).
   - Variables: `APP_DIR` = `/srv/kas`.
5. Tanpa `VPS_HOST`, job deploy hanya memberi peringatan dan melewati deploy (image tetap didorong ke GHCR), seperti di Tunas.

Catatan: `appleboy/ssh-action` mengirim skrip lewat SSH, jadi kunci ini **tidak** bisa dibatasi dengan `command=` di `authorized_keys`. Tindakan yang masuk akal: kunci khusus, user non-root yang hanya punya akses docker, dan jangan dipakai di tempat lain. Aksi ini juga tidak memverifikasi sidik jari host kecuali input `fingerprint` diisi; Tunas tidak memakainya, jadi di sini juga tidak.

## 7. [PEMILIK] Blok Caddy baru (tanpa menyentuh blok lain)

> **Periksa dulu pola `import` di Caddyfile utama** (mis. `grep -n import /etc/caddy/Caddyfile`). Di VPS ini polanya `sites/*.conf`, jadi berkas **harus** berakhiran `.conf` (bukan `.caddy`), kalau tidak Caddy mengabaikannya tanpa pesan. Bila polanya berbeda, sesuaikan nama berkas.

```bash
sudo cp /srv/kas/repo/deploy/caddy/kas.conf /etc/caddy/sites/kas.conf
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy      # hanya bila validate lulus
```

Cek:

```bash
curl -sI https://tunas.<domain-tunas-kamu>/ | head -1     # situs lain masih normal
curl -s https://kas.ardwiinoo.my.id/api/healthz            # setelah deploy pertama: {"status":"ok"}
```

Bila `caddy validate` gagal, hapus `/etc/caddy/sites/kas.conf` dan jangan reload. Pastikan Caddyfile utama memuat `import sites/*.conf`.

## 8. [PEMILIK] Deploy pertama

Setelah PR Fase 1 digabung ke `main`, CI membangun image, mendorong ke GHCR, lalu menjalankan deploy lewat SSH. Atau manual di VPS (urutan sama dengan skrip: **migrasi dulu**):

```bash
cd /srv/kas
export IMAGE_TAG=<sha-commit-penuh-40-karakter>
docker compose --env-file .env -f repo/deploy/docker-compose.yml --profile tools run --rm migrate
docker compose --env-file .env -f repo/deploy/docker-compose.yml up -d app
```

Cek:

```bash
docker ps --format '{{.Names}} {{.Ports}} {{.Status}}' | grep kas-harian     # 127.0.0.1:3003->3003, (healthy)
ss -ltnp | grep 3003                                                         # hanya 127.0.0.1
docker exec kas-harian-app-1 id -u                                           # bukan 0
curl -s https://kas.ardwiinoo.my.id/api/healthz
```

Gerbang penerimaan Fase 1: halaman kerangka terbuka di `https://kas.ardwiinoo.my.id`.

Bila migrasi gagal: skrip berhenti, versi lama (bila ada) tetap berjalan. Baca pesan kesalahan (tanpa kata sandi), perbaiki, ulangi.

## 9. [PEMILIK] Ukur memori, sesuaikan `mem_limit`

Mesin dipakai bersama. Setelah beberapa menit berjalan:

```bash
docker stats --no-stream kas-harian-app-1
free -m
```

`mem_limit` awal 320m (heap Node dibatasi 224 MB). Naikkan/turunkan di `deploy/docker-compose.yml` bila perlu dan catat hasilnya untuk agen.

## 10. [PEMILIK] Cadangan harian dan uji pulih

Database `dailycash` berisi ciphertext, jadi aman disalin ke luar mesin.

1. Tambahkan ke skrip cadangan harian yang sudah ada (sesuaikan dengan caranya), mis.:

   ```bash
   docker exec <kontainer-postgres> pg_dump -U postgres -Fc dailycash > /path/cadangan/dailycash-$(date +%F).dump
   ```

2. **Uji pulih** (wajib untuk gerbang Fase 1), pada database sementara:

   ```bash
   docker exec <kontainer-postgres> psql -U postgres -c "CREATE DATABASE dailycash_restore_test"
   docker exec -i <kontainer-postgres> pg_restore -U postgres --no-owner -d dailycash_restore_test < /path/cadangan/dailycash-<tanggal>.dump
   docker exec <kontainer-postgres> psql -U postgres -d dailycash_restore_test -c "\dt"
   # harus muncul: entries invites push_subscriptions reminders sessions users vault _prisma_migrations
   docker exec <kontainer-postgres> psql -U postgres -c "DROP DATABASE dailycash_restore_test"
   ```

Catat tanggal uji pulih yang berhasil.

## 11. Rollback

Skrip deploy otomatis kembali ke versi sehat terakhir bila versi baru tidak healthy dalam 2 menit. Manual:

```bash
cd /srv/kas && cat .last_good_tag
export IMAGE_TAG=<sha-lama>
docker compose --env-file .env -f repo/deploy/docker-compose.yml up -d app
```

Migrasi tidak dibatalkan otomatis. Migrasi baseline Fase 1 hanya membuat tabel baru.

## 12. [PEMILIK] Undangan pendaftaran (Fase 2)

Pendaftaran hanya dengan undangan. Buat undangan di VPS (sekali pakai, berlaku 7 hari; hanya hash token yang disimpan):

```bash
PG_CONTAINER=<kontainer-postgres> /srv/kas/repo/scripts/invite.sh
# mencetak: https://kas.ardwiinoo.my.id/daftar?i=<token>
```

- Skrip membaca hanya `APP_ORIGIN` dari `/srv/kas/.env` dan menjalankan `psql` lewat `docker exec` sebagai superuser Postgres (ubah dengan `PG_ADMIN_USER`). `--dry-run` mencetak tautan dan SQL tanpa menyimpan.
- Kirim tautan lewat kanal pribadi. Siapa pun yang memegang tautan sebelum dipakai bisa mendaftar.
- **`APP_ORIGIN` wajib benar** (`https://kas.ardwiinoo.my.id`): dipakai pemeriksaan Origin (CSRF). Salah = semua permintaan POST/PUT/DELETE ditolak 403.
- Cookie sesi bernama `__Host-session` dan bersifat `Secure`, jadi aplikasi hanya berfungsi lewat HTTPS (Caddy). Alamat klien diambil dari entri terakhir `X-Forwarded-For` yang ditambahkan Caddy; jangan menaruh proxy lain di depan Caddy tanpa memberi tahu agen.
- Pembatasan laju (login 5 gagal / 15 menit, daftar 10 / jam) disimpan di memori proses: restart kontainer mengosongkannya.
- Frasa pemulihan hilang = data pengguna hilang. Tidak ada cara pemulihan dari sisi server.

## 13. [PEMILIK] Pengingat harian (Fase 5, Web Push)

Pengingat memakai Web Push (VAPID). Tanpa kunci VAPID aplikasi tetap jalan; halaman Profil hanya menulis "Pengingat belum dikonfigurasi di server ini" dan penjadwal tidak aktif.

1. Buat kunci sekali (di laptop setelah `npm ci`, atau di VPS):

   ```bash
   npm run vapid:keys
   ```

   Salin tiga baris keluarannya ke `/srv/kas/.env` (`chmod 600`). Isi `VAPID_SUBJECT` dengan `mailto:` alamat Anda. **Jangan** ditempel ke obrolan, PR, atau commit. Mengganti kunci membatalkan semua langganan yang ada (pengguna harus mengaktifkan ulang pengingat).
2. Container hanya membaca `.env` saat dibuat ulang. Setelah mengubah `.env`:

   ```bash
   cd /srv/kas && docker compose --env-file .env -f repo/deploy/docker-compose.yml up -d --force-recreate app
   ```

3. Cek penjadwal aktif (satu baris per kejadian, tanpa data pengguna):

   ```bash
   docker logs kas-harian-app-1 2>&1 | grep -E 'scheduler_(started|disabled)'
   ```

   `scheduler_started` = aktif. `scheduler_disabled` = kunci VAPID belum terbaca.
4. **Penerimaan [PEMILIK]:** di ponsel Android, buka aplikasi, Profil, Pengingat, ketuk **Aktifkan pengingat** (izin baru diminta setelah ketukan itu), lalu **Kirim tes**: notifikasi harus muncul. Di iPhone, pasang dulu ke layar utama (Bagikan, Tambah ke Layar Utama, iOS 16.4 ke atas), buka dari ikonnya, lalu ulangi langkah yang sama.
5. Perilaku yang perlu diketahui:
   - Penjadwal berjalan di dalam proses aplikasi (ticker tiap menit), satu instance. Notifikasi dikirim **paling banyak sekali per hari per pengguna** (klaim atomik di basis data sebelum mengirim), dalam jendela 30 menit sejak jam pilihan, hanya pada hari yang dipilih, dan dilewati bila hari itu sudah ada catatan. Restart kontainer tidak mengirim ganda; jam yang terlewat lebih dari 30 menit (mis. server mati) dilewati untuk hari itu.
   - Isi notifikasi selalu umum ("Kas Harian: sudah catat pengeluaran hari ini?"), tanpa nama atau nominal.
   - Respons 404/410 dari layanan push menghapus langganan itu otomatis.
   - Tujuan push dibatasi ke layanan resmi (Google, Mozilla, Apple, Windows); alamat lain ditolak.

## 14. Yang sengaja belum dilakukan

- Supabase dan Vercel lama tetap berjalan dan tidak disentuh sampai Fase 7 (cutover) disetujui.
- Migrasi data lama dan cutover (Fase 7) belum dikerjakan; poles UI, aksesibilitas, dan anggaran kinerja penuh ada di Fase 6.
- Kunci Gemini lama harus dicabut saat pembersihan (PRD bagian 11).
