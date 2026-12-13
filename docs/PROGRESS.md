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

## Fase 4: Ringkasan, chart, target (selesai; cabang `feat/fase-4-ringkasan-target`)

- [x] 4a Ringkasan (donat, batang harian, 6 bulan, paling boros nyata; SVG sendiri 5,4 KB gzip), 4b target bulanan/per kategori dengan peringatan 80% dan 100% sekali per bulan.

## Fase 5: Pengingat (cabang `feat/fase-5-pengingat`, ditumpuk di atas Fase 4)

- [x] 5a. Langganan Web Push (VAPID, `web-push`), UI pengaturan di Profil (jam, hari, nyala/mati, Kirim tes, matikan di perangkat ini), izin hanya diminta setelah ketukan, anti SSRF pada alamat push.
- [x] 5b. Penjadwal dalam proses (ticker tiap menit): sekali per hari per pengguna (klaim atomik), jendela 30 menit, lewati bila sudah ada catatan, 404/410 menghapus langganan, penjelasan batas iOS. Muatan notifikasi konstan tanpa data.

Penerimaan [PEMILIK]: notifikasi tes di Android dan iPhone (dipasang ke layar utama); langkah di `docs/DEPLOY.md` bagian 13.

Belum bisa dibuktikan oleh agen (butuh GitHub/VPS/perangkat): CI hijau di GitHub, pengiriman push nyata.

## Fase 6: Poles UI dan kinerja (cabang `feat/fase-6-poles`, ditumpuk di atas Fase 5)

- [x] 6a. Pemindai token (`npm run tokens`, di CI), gerak halus + `prefers-reduced-motion` (diuji), keadaan kosong dan galat ramah (`error.tsx`, `not-found.tsx`, kartu galat muat).
- [x] 6b. axe tanpa pelanggaran WCAG A/AA di semua layar dan keadaan; anggaran kinerja lulus di ponsel kelas menengah (LCP <= 2,5 dtk, CLS <= 0,1, JS awal <= 150 KiB gzip); PWA dapat dipasang (installability Chromium); viewport bisa di-zoom.
- [x] Perbaikan pipeline CI: e2e dikunci ke zona waktu tetap (runner CI berjalan di UTC), diverifikasi di kontainer Linux.
- [x] Temuan keamanan diperbaiki: service worker tidak lagi men-cache halaman/RSC/API pengguna.

Belum bisa dibuktikan oleh agen (butuh GitHub/VPS/perangkat): CI hijau di GitHub dan uji di produksi.

Berikutnya: Fase 7 (migrasi data dan cutover, dipimpin pemilik), setelah PR Fase 4 sampai 6 digabung.

## Tambahan: Langganan (cabang `feat/langganan`)
- [x] Daftar langganan terenkripsi di vault, tagihan otomatis memotong saldo (bisa minus), tab "Langganan", ringkasan di Catat/Ringkasan, tes unit (12) dan e2e (3), a11y dan overflow 360 px lulus.
