## Context

E2EE membuat server tidak bisa menghitung apa pun tentang langganan; semuanya di klien. Catatan nyata (`entries`) sudah punya antrean offline idempoten berbasis id buatan klien. Vault (`vault.blob`) sudah punya kunci optimistis dengan penerapan ulang perubahan.

## Goals / Non-Goals

**Goals:** status tagihan yang dapat dipercaya tanpa menambah tabel server; aman terhadap dua perangkat; bekerja offline; fungsi domain murni yang mudah dites.
**Non-Goals:** pengingat tagihan dari server (server tak tahu tanggal tagih); impor langganan v2; pemasukan berulang.

## Decisions

1. **Status diturunkan, bukan disimpan.** "Dibayar" = ada entri dengan id deterministik. Alternatif (flag di vault per periode) ditolak: dua tempat kebenaran (flag dan catatan) bisa tidak sinkron bila catatan dihapus dari Riwayat.
2. **ID entri deterministik** `subEntryId(subId, periode)` (SHA-256, UUID versi 8). Alternatif UUID acak + pencarian `sub.id/period` di isi terenkripsi ditolak: dua perangkat offline akan membuat dua catatan. Dengan id deterministik, upsert `ON CONFLICT (id)` yang sudah ada menyatukannya. Konsekuensi: server dan klien tidak boleh mensyaratkan UUID versi 4 untuk `entries.id`.
3. **`skips` di vault**, bukan entri khusus. Tanda lewati tidak punya nominal dan tidak boleh muncul di Riwayat. Dibuang setelah 13 bulan agar vault (maks 64 KB) tidak membengkak.
4. **Periode terpisah dari bulan catatan.** Periode = bulan tagih; tanggal catatan = tanggal bayar. Ini mencegah tagihan Desember yang dibayar Januari muncul lagi sebagai Terlambat. Periode disimpan di `entry.sub.period`, dan id deterministik sudah memuatnya.
5. **Jendela terlambat 60 hari.** Mencegah daftar menumpuk tagihan lama yang tidak pernah ditandai (mis. sesudah bepergian), tanpa memotong saldo.
6. **Ubah nominal langganan tidak menyentuh catatan lama.** Berbeda dari v2 yang menutup dan membuat ulang langganan; di v3 catatan nyata sudah menyimpan nominalnya sendiri, jadi cukup mengubah `amt`.
7. **Fungsi domain murni** `subscriptions.ts`: `chargeDate`, `chargesIn`, `statusOf`, `groupsFor(month, today)`, `forecast(months)`, `sAndM(...)`, `subEntryId`. "Hari ini" selalu argumen.
8. **JS awal:** logika tanggal dasar kecil di bundel awal; halaman `/langganan`, sheet, dan prakiraan dimuat malas (anggaran 150 KiB).

## Risks / Trade-offs

- Pengguna lupa menandai → saldo tampak lebih tinggi. Mitigasi: lencana, kelompok Terlambat tampil juga di kartu Catat.
- Menghapus catatan dari Riwayat diam-diam membuat tagihan kembali Terlambat. Diterima dan dijelaskan lewat teks toast Urungkan.
- Pengguna yang menandai di dua perangkat dengan nominal berbeda: yang terakhir menang (upsert). Diterima.
- Tanggal bayar di bulan berbeda dengan periode membuat jumlah "Dibayar" kelompok Langganan (per periode) dan "pengeluaran bulan" (per tanggal) bisa berbeda. Label di UI harus jelas: "Tagihan periode Desember".

## Migration Plan

Tidak ada migrasi data (v3 repo baru). Satu-satunya perubahan lintas-kapabilitas: validasi `entries.id` menerima versi UUID apa pun.

## Open Questions

- Apakah catatan hasil tandai-dibayar boleh diubah nominalnya dari Riwayat? (Usulan: boleh; tetap berstatus Dibayar.)
- Apakah sheet tandai-dibayar perlu pintasan "Dibayar tepat nominal" satu ketukan di baris? (Usulan: ya, geser atau tombol kedua.)
