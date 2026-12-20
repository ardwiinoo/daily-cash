## ADDED Requirements

### Requirement: Langganan tidak memotong saldo secara otomatis
Sistem SHALL memperlakukan tagihan langganan sebagai prakiraan. Sistem SHALL NOT membuat catatan pengeluaran, mengubah saldo, ringkasan, donat, atau angka "terpakai" target hanya karena tanggal tagih sudah tiba atau lewat.

#### Scenario: Tanggal tagih lewat tanpa ditandai
- **WHEN** langganan "Netflix" Rp 186.000 bertanggal tagih 5 sudah lewat di bulan berjalan dan belum ditandai apa pun
- **THEN** saldo, total pengeluaran bulan ini, dan "terpakai" target tidak berubah
- **AND** tagihan itu tampil di kelompok "Terlambat" sebagai prakiraan

#### Scenario: Langganan baru dengan tanggal mulai hari ini
- **WHEN** pengguna menambah langganan bertanggal tagih 5 dengan tanggal mulai 2026-12-12
- **THEN** tidak ada tagihan Desember (tanggal tagih sebelum tanggal mulai) dan tidak ada catatan pengeluaran

#### Scenario: Langganan baru dengan tanggal mulai di awal bulan
- **WHEN** pengguna menambah langganan bertanggal tagih 5 dengan tanggal mulai 2026-12-01 pada 2026-12-12
- **THEN** tagihan Desember tampil sebagai "Terlambat" dan tidak ada catatan pengeluaran yang dibuat

### Requirement: Status tagihan diturunkan dari data nyata
Sistem SHALL menentukan status setiap tagihan (langganan, periode `YYYY-MM`) dari data, tanpa kolom status tersendiri: "Dibayar" bila ada catatan dengan id `subEntryId(subId, periode)`; "Dilewati" bila ada kunci `subId:periode` di `vault.skips`; selain itu "Menunggu" bila tanggal tagih belum lewat, atau "Terlambat" bila sudah lewat.

#### Scenario: Status Menunggu
- **WHEN** hari ini 2026-12-12 dan langganan bertanggal tagih 20 belum ditandai
- **THEN** tagihan Desember tampil sebagai "Menunggu"

#### Scenario: Status Dibayar mengalahkan Dilewati
- **WHEN** sebuah tagihan memiliki catatan dibayar dan juga kunci lewati karena data dari dua perangkat
- **THEN** status tagihan adalah "Dibayar"

#### Scenario: Jendela terlambat 60 hari
- **WHEN** hari ini 2026-12-12 dan sebuah tagihan bertanggal 2026-09-05 tidak pernah ditandai
- **THEN** tagihan itu tidak tampil di halaman Langganan dan tidak dihitung dalam angka apa pun

### Requirement: Menandai tagihan dibayar membuat catatan pengeluaran nyata
Sistem SHALL, saat pengguna menandai sebuah tagihan Menunggu atau Terlambat sebagai dibayar, membuat satu catatan pengeluaran dengan id `subEntryId(subId, periode)`, nominal yang dikonfirmasi pengguna (bawaan: nominal langganan), tanggal yang dipilih pengguna (bawaan: hari ini), kategori langganan, catatan berisi nama langganan, dan rujukan `sub: { id, period }`. Catatan itu SHALL ikut dihitung di saldo, ringkasan, donat, dan "terpakai" target pada bulan tanggal catatannya.

#### Scenario: Tandai dibayar dengan nilai bawaan
- **WHEN** pengguna mengetuk "Sudah dibayar" pada tagihan Netflix Desember (Rp 186.000) dan menyimpan tanpa mengubah isian pada 2026-12-12
- **THEN** satu catatan pengeluaran Rp 186.000 bertanggal 2026-12-12 dibuat
- **AND** saldo bulan Desember berkurang Rp 186.000
- **AND** tagihan pindah ke kelompok "Dibayar"

#### Scenario: Nominal berbeda dari langganan
- **WHEN** pengguna mengubah nominal menjadi Rp 195.000 di sheet tandai-dibayar lalu menyimpan
- **THEN** catatan dibuat dengan Rp 195.000
- **AND** nominal langganan tetap Rp 186.000

#### Scenario: Dibayar di bulan berikutnya
- **WHEN** pengguna menandai tagihan periode 2026-12 dibayar dengan tanggal 2027-01-02
- **THEN** catatan masuk ke pengeluaran bulan Januari 2027
- **AND** tagihan periode Desember berstatus "Dibayar" dan tidak muncul lagi sebagai Terlambat

#### Scenario: Dua perangkat menandai bersamaan
- **WHEN** dua perangkat menandai tagihan yang sama dibayar sebelum sempat sinkron
- **THEN** server menyimpan tepat satu catatan untuk id itu
- **AND** saldo hanya berkurang satu kali

#### Scenario: Ditandai saat offline
- **WHEN** pengguna menandai dibayar tanpa jaringan
- **THEN** catatan masuk antrean offline dan tagihan langsung tampil "Dibayar"
- **AND** saat daring kembali catatan terkirim tanpa menggandakan

### Requirement: Identifier catatan langganan bersifat deterministik
Sistem SHALL menurunkan `subEntryId(subId, periode)` sebagai 16 byte pertama `SHA-256("kas/sub/v1|" + subId + "|" + periode)` dengan bit versi diatur ke 8 dan bit varian ke RFC 4122, ditulis sebagai UUID. Fungsi SHALL menghasilkan nilai yang sama untuk masukan yang sama dan nilai berbeda untuk periode berbeda.

#### Scenario: Deterministik
- **WHEN** `subEntryId("sub-netflix", "2026-12")` dihitung dua kali
- **THEN** hasilnya identik dan berbentuk UUID versi 8 yang valid

#### Scenario: Beda periode
- **WHEN** `subEntryId("sub-netflix", "2026-12")` dibandingkan dengan `subEntryId("sub-netflix", "2027-01")`
- **THEN** hasilnya berbeda

### Requirement: Melewati dan membatalkan
Sistem SHALL membolehkan pengguna melewati satu bulan tagihan tanpa membuat catatan, dan membatalkan tanda Dibayar maupun Dilewati sehingga tagihan kembali ke Menunggu atau Terlambat. Membatalkan Dibayar SHALL menghapus catatan terkait. Menghapus catatan langganan dari Riwayat SHALL berakibat sama dengan membatalkan Dibayar.

#### Scenario: Lewati bulan ini
- **WHEN** pengguna mengetuk "Lewati bulan ini" pada tagihan Spotify Desember
- **THEN** tidak ada catatan dibuat dan saldo tidak berubah
- **AND** tagihan tampil di kelompok "Dilewati" dan tidak dihitung dalam prakiraan Desember

#### Scenario: Batalkan Dibayar
- **WHEN** pengguna mengetuk "Batalkan" pada tagihan Dibayar
- **THEN** catatan terkait dihapus (dengan opsi Urungkan) dan saldo kembali naik sebesar nominalnya
- **AND** tagihan kembali berstatus Menunggu atau Terlambat

#### Scenario: Hapus dari Riwayat
- **WHEN** pengguna menghapus catatan hasil tandai-dibayar dari Riwayat
- **THEN** tagihan terkait kembali berstatus Menunggu atau Terlambat

#### Scenario: Batalkan Dilewati
- **WHEN** pengguna mengetuk "Batalkan" pada tagihan Dilewati
- **THEN** kunci lewati dihapus dari vault dan tagihan kembali ke Menunggu atau Terlambat

### Requirement: Tanggal tagih dan siklus
Sistem SHALL menghitung tanggal tagih bulanan pada `day` setiap bulan sejak tanggal mulai, menjepit hari 29 sampai 31 ke hari terakhir bulan itu; tagihan tahunan SHALL jatuh hanya pada `month` yang ditentukan. Tagihan sebelum tanggal mulai dan setelah `until` (bila Berhenti) SHALL tidak ada.

#### Scenario: Penjepitan akhir bulan
- **WHEN** langganan bertanggal tagih 31 dihitung untuk Februari 2027
- **THEN** tanggal tagihnya 2027-02-28

#### Scenario: Kabisat
- **WHEN** langganan tahunan bertanggal 29 Februari dihitung untuk Februari 2028 dan Februari 2027
- **THEN** tanggal tagihnya 2028-02-29 dan 2027-02-28

#### Scenario: Langganan tahunan di bulan lain
- **WHEN** langganan tahunan bulan Maret dihitung untuk Desember
- **THEN** tidak ada tagihan pada bulan itu

#### Scenario: Langganan Berhenti
- **WHEN** langganan berstatus Berhenti dengan `until` 2026-10-15
- **THEN** tagihan setelah 2026-10-15 tidak ada
- **AND** catatan dibayar sebelumnya tetap ada

### Requirement: Daftar tagihan bulan berjalan
Sistem SHALL menampilkan tagihan bulan berjalan dalam kelompok Terlambat, Menunggu, Dibayar, dan Dilewati, masing-masing dengan jumlah dan total nominalnya, dan membedakan kelompok dengan label teks selain warna.

#### Scenario: Ringkasan kelompok
- **WHEN** bulan ini ada Netflix Rp 186.000 Dibayar, Spotify Rp 55.000 Dilewati, dan dua tagihan Menunggu Rp 59.000 dan Rp 40.000
- **THEN** total Dibayar Rp 186.000, Dilewati Rp 55.000, dan Menunggu Rp 99.000
- **AND** total Menunggu tidak dihitung sebagai pengeluaran

#### Scenario: Keadaan kosong
- **WHEN** pengguna belum punya langganan
- **THEN** halaman menampilkan ajakan menambah langganan dan menjelaskan bahwa tagihan hanya memotong saldo setelah ditandai dibayar

### Requirement: Prakiraan 12 bulan
Sistem SHALL menampilkan total prakiraan per bulan untuk 12 bulan mulai bulan berjalan: jumlah tagihan langganan aktif pada bulan itu, tidak termasuk yang Dilewati; tagihan tahunan SHALL dihitung sebesar nominal penuh pada bulan jatuh tempo.

#### Scenario: Tahunan hanya di bulannya
- **WHEN** ada langganan bulanan Rp 100.000 dan tahunan Rp 1.200.000 bulan Maret
- **THEN** prakiraan Maret Rp 1.300.000 dan bulan lain Rp 100.000

### Requirement: Angka untuk target
Sistem SHALL menyediakan fungsi domain murni yang, diberi daftar langganan, entri bulan itu, kunci lewati, dan tanggal hari ini, mengembalikan `S` (jumlah tagihan Dibayar pada periode bulan itu) dan `M` (jumlah tagihan Menunggu atau Terlambat, tidak termasuk Dilewati), tanpa membaca jam global.

#### Scenario: S dan M
- **WHEN** bulan ini ada tagihan Dibayar Rp 186.000 dan Menunggu Rp 59.000 dan Rp 40.000
- **THEN** `S` = 186.000 dan `M` = 99.000

### Requirement: Lencana tab Langganan
Sistem SHALL menampilkan lencana angka pada tab Langganan sebanyak tagihan Terlambat ditambah tagihan Menunggu yang jatuh tempo dalam 3 hari ke depan, dan menyembunyikannya bila nol.

#### Scenario: Lencana
- **WHEN** ada satu tagihan Terlambat dan satu Menunggu jatuh tempo besok
- **THEN** lencana menampilkan 2

#### Scenario: Semua beres
- **WHEN** tidak ada tagihan Terlambat atau jatuh tempo dalam 3 hari
- **THEN** tidak ada lencana

### Requirement: Langganan terenkripsi dan terbatas
Sistem SHALL menyimpan langganan dan kunci lewati hanya di dalam `vault.blob` terenkripsi, membatasi 60 langganan dengan nama sampai 30 karakter, membuang kunci lewati yang lebih tua dari 13 bulan, dan membersihkan data tidak valid saat vault dibaca tanpa melempar galat. Server SHALL NOT menerima atau menyimpan data langganan dalam bentuk terbaca.

#### Scenario: Batas jumlah
- **WHEN** pengguna mencoba menambah langganan ke-61
- **THEN** penambahan ditolak dengan pesan yang jelas

#### Scenario: Data rusak
- **WHEN** vault berisi langganan bernominal negatif dan satu yang valid
- **THEN** yang rusak dibuang dan yang valid tetap

#### Scenario: Tidak ada teks terbaca di basis data
- **WHEN** alur lengkap (tambah langganan, tandai dibayar) dijalankan dengan nama "Netflix Uji"
- **THEN** pencarian "Netflix Uji" dan nominalnya di seluruh tabel basis data tidak menemukan apa pun
