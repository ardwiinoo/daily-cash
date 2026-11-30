import type { Category } from "./categories";
import { sortEntries, type Entry } from "./history";

/**
 * Sel yang diawali = + - @ (atau tab/CR) dianggap rumus oleh Excel/Sheets: beri awalan tanda petik
 * agar tidak dieksekusi (CSV injection).
 */
function safeCell(value: string): string {
  const v = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
}

/** CSV dibuat di peramban dari data yang sudah didekripsi (PRD 7.5). Awalan BOM agar Excel membaca UTF-8. */
export function entriesToCsv(entries: Entry[], categories: Category[]): string {
  const header = ["Tanggal", "Waktu", "Tipe", "Kategori", "Jumlah (Rp)", "Catatan"];
  const rows = sortEntries(entries)
    .reverse()
    .map((e) => {
      const cat = categories.find((c) => c.id === e.cat)?.nama ?? e.cat;
      const time = /T(\d{2}:\d{2})/.exec(e.ts)?.[1] ?? "";
      return [e.occurredOn, time, e.type === "in" ? "Pemasukan" : "Pengeluaran", cat, String(e.amt), e.note].map(safeCell).join(",");
    });
  return `﻿${[header.join(","), ...rows].join("\r\n")}\r\n`;
}
