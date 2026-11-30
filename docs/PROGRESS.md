# PROGRESS

## Fase 1: Fondasi dan platform (selesai, ter-deploy)

- [x] 1a. Bersihkan repo, standalone, Dockerfile non-root, compose, `/api/healthz`.
- [x] 1b. Skema baru + migrasi baseline, role aplikasi terbatas, RLS, fungsi `SECURITY DEFINER` sempit, `withUser`.
- [x] 1c. CI/CD dan `docs/DEPLOY.md`.
- [x] 1d. `tokens.css`, skrip kontras, komponen dasar, bilah navigasi bawah.

### Perbaikan sisa Fase 1 (cabang `fix/fase-1-sisa`)

- [x] `.env.example` terlacak (`!.env.example`), nilai kosong.
- [x] `/opt/kas-harian` menjadi `/srv/kas`; contoh Caddy menjadi `kas.conf` + peringatan pola `import`; `script_stop` dihapus dari `ci.yml`.

## Fase 2: Auth, sesi, enkripsi (cabang `feat/fase-2-auth-enkripsi`; 2d passkey dilewati)

- [x] 2a. Frasa 12 kata BIP-39 (`@scure/bip39`), HKDF-SHA-256 (`dc/id`, `dc/auth`, `dc/enc`), argon2id (`@noble/hashes`), `/daftar` dengan undangan + uji ulang 3 kata, `/masuk` (12 kolom, tempel penuh), `scripts/invite.sh`, batas 50.000 entri dan 4 KB.
- [x] 2b. Sesi (`__Host-session`, SHA-256, 30 hari berjalan, batas 90 hari), identitas hanya dari cookie, `session_lookup`, `set_config` per transaksi, pemeriksaan Origin, pembatasan laju (login dan daftar), halaman Profil (perangkat aktif, keluar, keluar semua).
- [x] 2c. AES-256-GCM + AAD, `CryptoKey` non-extractable di IndexedDB, API `entries` (id klien, idempoten) dan `vault` (kunci optimistis), CSP ber-nonce (`src/proxy.ts`), SRI (sebagian, lihat DECISIONS), semua aksi server lama sudah hilang.

Belum bisa dibuktikan oleh agen (butuh VPS/GitHub): CI hijau di GitHub dan uji di produksi. Lihat `docs/DEPLOY.md` bagian 12.

Berikutnya: Fase 3 (fitur inti), setelah PR Fase 2 digabung.
