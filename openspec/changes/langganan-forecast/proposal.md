## Why

Di v2, tagihan langganan dihitung otomatis dari daftar langganan dan langsung memotong saldo, ringkasan, dan target begitu tanggal tagihnya lewat. Tidak ada cara menyatakan bahwa tagihan bulan ini tidak dibayar (dijeda, kartu ditolak, sengaja dilewati), sehingga langganan yang masih ada di daftar tetap terpotong. Angka saldo dan target jadi tidak mencerminkan uang yang benar-benar keluar.

## What Changes

- Daftar langganan menjadi sumber **prakiraan**. Tagihan tidak lagi membuat pengeluaran otomatis.
- Pengguna menandai tagihan sebagai **dibayar** (nominal dan tanggal bisa disesuaikan). Hanya saat itu sebuah catatan pengeluaran nyata dibuat dan memotong saldo, ringkasan, dan target.
- Pengguna dapat **melewati** bulan tertentu dan **membatalkan** tanda dibayar atau lewati.
- Halaman Langganan menampilkan bulan berjalan dalam empat kelompok (Terlambat, Menunggu, Dibayar, Dilewati) dan prakiraan 12 bulan ke depan.
- Lencana di tab Langganan untuk tagihan terlambat atau jatuh tempo dalam 3 hari.
- Kartu target memisahkan langganan menunggu dari belanja variabel (jatah harian dan proyeksi akhir bulan), diselesaikan di change `ringkasan-target`; change ini hanya menyediakan angka `S` (dibayar) dan `M` (menunggu) lewat fungsi domain.

## Capabilities

### New Capabilities
- `subscriptions`: daftar langganan, status tagihan per bulan yang diturunkan dari data nyata, tandai dibayar/lewati/batalkan, prakiraan.

### Modified Capabilities
(tidak ada; repo v3 dimulai dari kosong. Bergantung pada kapabilitas `entries` dan `vault` dari change sebelumnya.)

## Impact

- Klien saja: `src/lib/domain/subscriptions.ts`, halaman `/langganan`, sheet tandai-bayar, tab navigasi kelima, perluasan isi vault (`subs`, `skips`) dan isi entri (`sub`).
- Server: **tidak ada perubahan skema atau rute**. Server hanya perlu menerima UUID berbentuk benar untuk `entries.id` (versi 8).
- Tidak ada migrasi data dari v2 (lihat PRD bagian 10.3).
