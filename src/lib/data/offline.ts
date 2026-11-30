// Pemuat malas untuk antrean offline + pengiriman (queue.ts, sync.ts). Kodenya baru diunduh saat dibutuhkan
// (menyimpan/menghapus catatan, atau ada operasi tertunda), bukan di muatan awal halaman (anggaran JS awal, PRD 9.2).
//
// Petunjuk di localStorage ("kas-queue-pending"): "1" = ada operasi tertunda, "0" = antrean kosong, kosong/tidak ada =
// belum diketahui (diperiksa sekali). Hanya petunjuk untuk melewati pemuatan modul; kebenaran tetap di IndexedDB.

const FLAG = "kas-queue-pending";

export const queueHint = {
  get(): "1" | "0" | null {
    try {
      const v = localStorage.getItem(FLAG);
      return v === "1" || v === "0" ? v : null;
    } catch {
      return null;
    }
  },
  set(v: "1" | "0") {
    try {
      localStorage.setItem(FLAG, v);
    } catch {
      /* penyimpanan tidak tersedia: petunjuk saja */
    }
  },
};

export const loadOffline = () => import("./offline-impl");
