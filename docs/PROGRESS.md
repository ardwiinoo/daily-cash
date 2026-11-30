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

## Fase 3: Fitur inti (cabang `feat/fase-3-fitur-inti`)

- [x] 3a. Catat: sapaan menurut jam + nama, saldo bulan ini (bisa disembunyikan, bawaan tersembunyi), numpad, chip tanggal (Hari ini, Kemarin, tanggal lain; masa depan ditolak), kategori dengan tombol "+", Simpan dengan toast Urungkan 5 detik, daftar "Hari ini" yang bisa diubah.
- [x] 3b. Kategori kustom: nama (maks 20, unik per tipe, tanpa spasi ganda), warna (8 pastel), ikon; urutan, ubah, arsip; hapus yang dipakai = arsip; "Lainnya" terlindungi.
- [x] 3c. Riwayat: bulan awal = bulan berjalan, per hari dengan total, cari dan filter di perangkat, ubah dan hapus lewat sheet, geser untuk hapus dengan Urungkan.
- [x] 3d. Profil: nama, kategori, periksa frasa, perangkat aktif, ekspor CSV di perangkat, zona berbahaya (hapus semua data, hapus akun; wajib ketik HAPUS), Tentang (termasuk batas kepercayaan pada pemilik server).
- [x] 3e. Antrean offline: catat/ubah/hapus saat offline, "menunggu sinkron", kirim otomatis saat daring, idempoten (id dari klien).

Belum bisa dibuktikan oleh agen (butuh GitHub/VPS): CI hijau di GitHub dan uji di produksi.

Berikutnya: Fase 4 (Ringkasan, chart, target), setelah PR Fase 3 digabung.
