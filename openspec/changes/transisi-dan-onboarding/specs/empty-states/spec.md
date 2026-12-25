# Spec Delta

## Purpose

Defines what each screen says and offers when there is nothing to show yet, so an empty screen reads as a beginning and not as a failure.

## ADDED Requirements

### Requirement: Empty screens invite one action
When a screen has nothing to show, it SHALL present a small drawing, a short gentle text, and exactly one action. The drawing SHALL be hidden from assistive technology.

#### Scenario: Riwayat without entries
- **WHEN** the current month has no entries
- **THEN** Riwayat shows "Belum ada catatan di bulan ini." and the link "Catat sekarang", which opens Catat

#### Scenario: Ringkasan without entries
- **WHEN** the shown month has no entries
- **THEN** Ringkasan shows "Belum ada catatan di bulan ini." and the link "Catat sekarang" in place of the charts

#### Scenario: Langganan without subscriptions
- **WHEN** the person has no subscriptions
- **THEN** Langganan shows "Belum ada langganan", explains that a bill reduces the balance only once marked as paid, and offers a single button "Tambah langganan"

#### Scenario: Search without matches
- **WHEN** a search or filter in Riwayat matches nothing
- **THEN** the screen shows "Tidak ada catatan yang cocok." and the button "Hapus pencarian", which clears the search and all filters

### Requirement: Catat welcomes the first entry
While the current month has no entries, Catat SHALL show a short invitation below its form with the action "Lihat panduan". The invitation SHALL NOT move the form, and SHALL disappear once an entry is saved.

#### Scenario: No entries this month
- **WHEN** a person without entries this month opens Catat online
- **THEN** below "Simpan" the text "Belum ada catatan bulan ini. Mulai dari satu pengeluaran hari ini ya." appears, and "Lihat panduan" opens the guide

#### Scenario: First entry saved
- **WHEN** the person saves an entry
- **THEN** the invitation is gone

#### Scenario: Not known
- **WHEN** the entries of this month cannot be loaded, for example offline
- **THEN** the invitation is not shown

### Requirement: Empty is never confused with failure or loading
An empty state SHALL appear only after the data was loaded successfully. A failed or unfinished load SHALL show the error or the skeleton instead.

#### Scenario: Load fails
- **WHEN** Riwayat's data request fails
- **THEN** the error with "Coba lagi" is shown and "Belum ada catatan di bulan ini." is not
