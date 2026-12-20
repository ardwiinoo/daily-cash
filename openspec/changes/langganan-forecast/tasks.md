## 1. Domain murni (`src/lib/domain/subscriptions.ts`)

- [ ] 1.1 Tipe `Subscription`, konstanta batas (60, 30), `cleanSubs`, `cleanSkips` (buang > 13 bulan)
- [ ] 1.2 `chargeDate` (jepit akhir bulan, kabisat, tahunan), `chargesIn`
- [ ] 1.3 `subEntryId` (SHA-256 sinkron/WebCrypto, versi 8, varian RFC 4122) + tes vektor
- [ ] 1.4 `statusOf` dan `groupsFor(month, today)` dengan jendela terlambat 60 hari
- [ ] 1.5 `forecast(12 bulan)` dan `sAndM`
- [ ] 1.6 Tes unit untuk setiap scenario spec (nama tes memuat nama requirement)

## 2. Vault dan data

- [ ] 2.1 Perluas `VaultData` dengan `subs` dan `skips`; `normalizeVault` tidak melempar
- [ ] 2.2 Perluas isi entri dengan `sub?: { id, period }`; validasi saat enkripsi/dekripsi
- [ ] 2.3 Pastikan `entries.id` menerima UUID versi apa pun di klien, API, dan CHECK basis data bila ada
- [ ] 2.4 Tes db: upsert id deterministik dua kali = satu baris; IDOR; tidak ada teks terbaca

## 3. UI

- [ ] 3.1 Tab kelima "Langganan" dan lencana (muat malas)
- [ ] 3.2 Halaman `/langganan`: kartu ringkas bulan ini, empat kelompok, label teks + ikon
- [ ] 3.3 Sheet tambah/ubah/hentikan langganan
- [ ] 3.4 Sheet tandai-dibayar (nominal, tanggal) dan aksi Lewati / Batalkan dengan Urungkan
- [ ] 3.5 Prakiraan 12 bulan
- [ ] 3.6 Keadaan kosong dan galat ramah

## 4. Integrasi

- [ ] 4.1 Hapus dari Riwayat catatan bertanda `sub` mengembalikan status tagihan (tes)
- [ ] 4.2 Antrean offline: tandai-batalkan-tandai menjadi satu operasi per entri (tes)
- [ ] 4.3 Ekspor CSV memuat catatan hasil tandai-dibayar sebagai catatan biasa

## 5. Kualitas

- [ ] 5.1 e2e: tandai bayar mengubah saldo; tidak ditandai tidak mengubah; lewati; batalkan; dua konteks bersamaan menghasilkan satu catatan
- [ ] 5.2 axe tanpa pelanggaran di halaman dan sheet baru
- [ ] 5.3 Anggaran JS awal tetap ≤ 150 KiB di semua rute
- [ ] 5.4 Perbarui `docs/PROGRESS.md` lokal dan arsipkan change
