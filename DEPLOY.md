# DEPLOY Kas Harian v2 (VPS)

Langkah bertanda **[PEMILIK]** dikerjakan oleh pemilik VPS. Agen tidak punya akses ke VPS, Supabase, atau Vercel.
Kerjakan berurutan. Setiap langkah punya cara cek singkat.

> Belum ada contoh `DEPLOY.md` proyek Tunas di repo ini, jadi gaya mengikuti PRD bagian 4 dan 12. Bila gayanya perlu disamakan, kirim contohnya.

**Aturan:** jangan tempel kata sandi, `.env`, atau kunci ke obrolan, PR, atau log. Versi Vercel/Supabase yang sedang berjalan **tidak disentuh** di fase ini.

Gambaran:

```
Internet ──► Caddy (host :443) ──► kontainer kas-harian-app-1 (127.0.0.1:3003)
                                         │ jaringan Docker "appnet"
                                         ▼
                                   Postgres (kontainer yang sudah ada), database dailycash
```

Isi di tempat: `/opt/kas-harian/` berisi `.env` (chmod 600), `repo/` (checkout publik), `remote-deploy.sh` (salinan skrip), `.last_good_tag`.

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
sudo mkdir -p /opt/kas-harian && sudo chown "$USER": /opt/kas-harian
cd /opt/kas-harian
git clone https://github.com/ardwiinoo/daily-cash.git repo
cp repo/.env.example .env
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

## 6. [PEMILIK] Kunci SSH khusus deploy

Kunci ini hanya boleh menjalankan satu skrip.

1. Di laptop: `ssh-keygen -t ed25519 -f kas-deploy -C "kas-deploy ci" -N ""` (jangan dipakai untuk hal lain).
2. Di VPS, salin skrip dan pasang kunci publik dengan perintah paksa:

   ```bash
   cp /opt/kas-harian/repo/deploy/remote-deploy.sh /opt/kas-harian/remote-deploy.sh
   chmod 755 /opt/kas-harian/remote-deploy.sh
   # tambahkan SATU baris ke ~/.ssh/authorized_keys milik user deploy:
   command="/opt/kas-harian/remote-deploy.sh",restrict ssh-ed25519 AAAA...isi-kunci-publik... kas-deploy ci
   ```

   User yang dipakai harus boleh menjalankan `docker` dan menulis `/opt/kas-harian`. Skrip disalin keluar dari checkout agar perubahan di repo tidak otomatis mengubah apa yang boleh dijalankan kunci ini; salin ulang manual bila skrip berubah.
3. Di GitHub: Settings → Environments → buat `production`, lalu Secrets (di environment itu):
   - `DEPLOY_SSH_KEY`: isi **kunci privat** `kas-deploy` (lalu hapus berkas di laptop atau simpan di pengelola kata sandi).
   - `DEPLOY_HOST`, `DEPLOY_USER`.
   - `DEPLOY_KNOWN_HOSTS`: keluaran `ssh-keyscan -t ed25519 <host>`; cocokkan sidik jarinya dengan yang kamu kenal sebelum disimpan.
4. Opsional tapi disarankan: batasi `production` agar hanya cabang `main` yang boleh deploy.

## 7. [PEMILIK] Blok Caddy baru (tanpa menyentuh blok lain)

```bash
sudo cp /opt/kas-harian/repo/deploy/caddy/kas.caddy /etc/caddy/sites/kas.caddy
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy      # hanya bila validate lulus
```

Cek:

```bash
curl -sI https://tunas.<domain-tunas-kamu>/ | head -1     # situs lain masih normal
curl -s https://kas.ardwiinoo.my.id/api/healthz            # setelah deploy pertama: {"status":"ok"}
```

Bila `caddy validate` gagal, hapus `/etc/caddy/sites/kas.caddy` dan jangan reload. Pastikan Caddyfile utama memuat `import sites/*` (atau sejenisnya).

## 8. [PEMILIK] Deploy pertama

Setelah PR Fase 1 digabung ke `main`, CI membangun image, mendorong ke GHCR, lalu menjalankan deploy lewat SSH. Atau manual di VPS (urutan sama dengan skrip: **migrasi dulu**):

```bash
cd /opt/kas-harian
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
cd /opt/kas-harian && cat .last_good_tag
export IMAGE_TAG=<sha-lama>
docker compose --env-file .env -f repo/deploy/docker-compose.yml up -d app
```

Migrasi tidak dibatalkan otomatis. Migrasi baseline Fase 1 hanya membuat tabel baru.

## 12. Yang sengaja belum dilakukan

- Supabase dan Vercel lama tetap berjalan dan tidak disentuh sampai Fase 7 (cutover) disetujui.
- Auth, enkripsi, dan fitur aplikasi belum ada (Fase 2 dan seterusnya). Aplikasi di VPS hanya halaman kerangka dan `/api/healthz`.
- Kunci Gemini lama harus dicabut saat pembersihan (PRD bagian 11).
