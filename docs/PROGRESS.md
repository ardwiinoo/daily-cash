# PROGRESS

## Fase 1: Fondasi dan platform (selesai, ter-deploy)

- [x] 1a. Bersihkan repo, standalone, Dockerfile non-root, compose, `/api/healthz`.
- [x] 1b. Skema baru + migrasi baseline, role aplikasi terbatas, RLS, fungsi `SECURITY DEFINER` sempit, `withUser`.
- [x] 1c. CI/CD dan `docs/DEPLOY.md`.
- [x] 1d. `tokens.css`, skrip kontras, komponen dasar, bilah navigasi bawah.
- [x] Perbaikan sisa (`.env.example`, `/srv/kas`, `kas.conf`, `script_stop`).

## Fase 2: Auth, sesi, enkripsi (selesai, digabung; 2d passkey dilewati)

- [x] 2a. Frasa 12 kata BIP-39, HKDF, argon2id, pendaftaran dengan undangan, login 12 kolom, `scripts/invite.sh`.
- [x] 2b. Sesi `__Host-session`, identitas hanya dari cookie, Origin check, pembatasan laju, perangkat aktif.
- [x] 2c. AES-256-GCM + AAD, `CryptoKey` non-extractable, API `entries` dan `vault`, CSP ber-nonce, SRI (sebagian).

## Fase 3: Fitur inti (selesai, PR terbuka/ditunggu; cabang `feat/fase-3-fitur-inti`)

- [x] 3a Catat, 3b kategori kustom, 3c Riwayat, 3d Profil (ekspor CSV, zona berbahaya), 3e antrean offline. Detail di `docs/DECISIONS.md`.

## Fase 4: Ringkasan, chart, target (cabang `feat/fase-4-ringkasan-target`, ditumpuk di atas Fase 3)

- [x] 4a. Ringkasan: kartu pemasukan/pengeluaran/saldo (saklar sembunyikan), donat per kategori (5 teratas + kategori lain, tautan ke Riwayat), kalimat "paling boros" dari data nyata, batang harian (rata-rata dan jatah harian), pemasukan vs pengeluaran 6 bulan. SVG buatan sendiri, 5,4 KB gzip (anggaran 30 KB), bergaris tepi, dengan padanan teks.
- [x] 4b. Target bulanan (dan per kategori): kartu target, jatah harian tersisa, perkiraan akhir bulan (mulai hari ke-5), peringatan 80% dan 100% sekali per bulan di dalam aplikasi.

Belum bisa dibuktikan oleh agen (butuh GitHub/VPS): CI hijau di GitHub dan uji di produksi.

Berikutnya: Fase 5 (pengingat Web Push), setelah PR Fase 3 dan 4 digabung.
