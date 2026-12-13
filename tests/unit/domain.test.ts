import { describe, expect, it } from "vitest";
import { activeCategories, defaultCategories } from "@/lib/domain/categories";
import { addCategory, moveCategory, removeCategory, setArchived, updateCategory, validateName } from "@/lib/domain/categories-edit";
import { entriesToCsv } from "@/lib/domain/csv";
import { formatDayLabel } from "@/lib/domain/dates-day";
import { addMonths, chunkRange, currentMonth, daysInMonth, isFuture, isValidDate, localIso, monthRange, todayLocal } from "@/lib/domain/dates";
import { greeting, partOfDay } from "@/lib/domain/greeting";
import { filterEntries, groupByDay, overlayPending, totals, type Entry } from "@/lib/domain/history";
import { MAX_AMOUNT, applyKey, formatRupiah, parseAmount } from "@/lib/domain/money";
import { defaultVault, normalizeVault } from "@/lib/domain/vault-model";

const e = (over: Partial<Entry> = {}): Entry => ({ id: crypto.randomUUID(), occurredOn: "2026-12-01", amt: 10000, type: "out", cat: "out-makan", note: "", ts: "2026-12-01T12:00:00+07:00", ...over });

describe("sapaan (PRD 8.2)", () => {
  it("batas jam: pagi 04-10, siang 11-14, sore 15-17, malam 18-03", () => {
    const expected: Record<number, string> = { 0: "malam", 3: "malam", 4: "pagi", 10: "pagi", 11: "siang", 14: "siang", 15: "sore", 17: "sore", 18: "malam", 23: "malam" };
    for (const [h, p] of Object.entries(expected)) expect(partOfDay(Number(h))).toBe(p);
    for (let h = 0; h < 24; h++) expect(["pagi", "siang", "sore", "malam"]).toContain(partOfDay(h));
  });
  it("dengan dan tanpa nama", () => {
    expect(greeting(8, "Viona")).toBe("Selamat pagi, Viona");
    expect(greeting(8, "  ")).toBe("Selamat pagi");
    expect(greeting(20, "")).toBe("Selamat malam");
  });
});

describe("tanggal lokal", () => {
  it("todayLocal memakai tanggal lokal, bukan UTC", () => {
    expect(todayLocal(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
    expect(todayLocal(new Date(2027, 0, 1, 0, 0))).toBe("2027-01-01");
    expect(currentMonth(new Date(2026, 10, 30, 23, 59))).toBe("2026-11");
  });
  it("addMonths, daysInMonth, monthRange (termasuk Februari kabisat dan pergantian tahun)", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-03", -14)).toBe("2025-01");
    expect(daysInMonth("2028-02")).toBe(29);
    expect(daysInMonth("2026-02")).toBe(28);
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });
  it("isValidDate dan isFuture (masa depan ditolak)", () => {
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("x")).toBe(false);
    const now = new Date(2026, 11, 1, 10);
    expect(isFuture("2026-12-02", now)).toBe(true);
    expect(isFuture("2026-12-01", now)).toBe(false);
    expect(isFuture("2026-11-30", now)).toBe(false);
  });
  it("localIso berformat ISO dengan selisih zona", () => {
    expect(localIso(new Date(2026, 11, 1, 7, 5, 9))).toMatch(/^2026-12-01T07:05:09[+-]\d{2}:\d{2}$/);
  });
  it("label hari: Hari ini, Kemarin, lainnya", () => {
    const now = new Date(2026, 11, 1, 10);
    expect(formatDayLabel("2026-12-01", now)).toBe("Hari ini");
    expect(formatDayLabel("2026-11-30", now)).toBe("Kemarin");
    expect(formatDayLabel("2026-11-20", now)).toMatch(/20/);
  });
  it("chunkRange memecah rentang panjang tanpa celah atau tumpang tindih", () => {
    const parts = chunkRange("2024-01-01", "2026-12-31", 366);
    expect(parts[0].from).toBe("2024-01-01");
    expect(parts.at(-1)!.to).toBe("2026-12-31");
    for (let i = 1; i < parts.length; i++) {
      const prev = new Date(`${parts[i - 1].to}T00:00:00Z`);
      prev.setUTCDate(prev.getUTCDate() + 1);
      expect(parts[i].from).toBe(prev.toISOString().slice(0, 10));
    }
    expect(chunkRange("2026-12-01", "2026-12-01")).toEqual([{ from: "2026-12-01", to: "2026-12-01" }]);
  });
});

describe("uang dan numpad", () => {
  it("applyKey: angka, 000, hapus, batas", () => {
    let a = 0;
    for (const k of ["1", "5", "000"] as const) a = applyKey(a, k);
    expect(a).toBe(15000);
    expect(applyKey(a, "back")).toBe(1500);
    expect(applyKey(0, "back")).toBe(0);
    expect(applyKey(0, "000")).toBe(0);
    expect(applyKey(MAX_AMOUNT, "1")).toBe(MAX_AMOUNT);
    expect(applyKey(5, "clear")).toBe(0);
  });
  it("formatRupiah dan parseAmount", () => {
    expect(formatRupiah(15000)).toBe("Rp 15.000");
    expect(formatRupiah(0)).toBe("Rp 0");
    expect(formatRupiah(-2500)).toBe("-Rp 2.500");
    expect(parseAmount("Rp 15.000")).toBe(15000);
    expect(parseAmount("")).toBe(0);
    expect(parseAmount("99999999999999999999")).toBe(MAX_AMOUNT);
  });
});

describe("kategori kustom (PRD 8.3)", () => {
  const base = defaultCategories();
  it("bawaan: 7 pengeluaran dan 5 pemasukan dengan Lainnya di akhir", () => {
    expect(activeCategories(base, "out").map((c) => c.nama)).toEqual(["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Lainnya"]);
    expect(activeCategories(base, "in").map((c) => c.nama)).toEqual(["Gaji", "Bonus", "Freelance", "Hadiah", "Lainnya"]);
  });
  it("validasi nama: kosong, > 20, spasi ganda, duplikat per tipe (tanpa beda huruf)", () => {
    expect(validateName(base, "out", "")).toMatch(/wajib/);
    expect(validateName(base, "out", "x".repeat(21))).toMatch(/20/);
    expect(validateName(base, "out", "Kopi  susu")).toMatch(/spasi ganda/);
    expect(validateName(base, "out", "makan")).toMatch(/Sudah ada/);
    expect(validateName(base, "in", "Makan")).toBeNull(); // unik per tipe
    expect(validateName(base, "out", "  Kopi susu ")).toBeNull();
    expect(validateName(base, "out", "Makan", "out-makan")).toBeNull(); // nama sendiri boleh
  });
  it("tambah: urutan di akhir, id unik; nama tidak sah ditolak", () => {
    const a = addCategory(base, { nama: "Kopi", tipe: "out", warna: "butter", ikon: "☕" });
    const b = addCategory(a, { nama: "Rokok", tipe: "out", warna: "rose", ikon: "📦" });
    expect(activeCategories(b, "out").at(-1)!.nama).toBe("Rokok");
    expect(new Set(b.map((c) => c.id)).size).toBe(b.length);
    expect(() => addCategory(base, { nama: "Makan", tipe: "out", warna: "rose", ikon: "☕" })).toThrow();
    expect(() => addCategory(base, { nama: "Aman", tipe: "out", warna: "merah" as never, ikon: "☕" })).toThrow();
    expect(() => addCategory(base, { nama: "Aman", tipe: "out", warna: "rose", ikon: "<script>" })).toThrow();
  });
  it("ubah nama/warna/ikon; nama bentrok ditolak", () => {
    const u = updateCategory(base, "out-makan", { nama: "Makan siang", warna: "mint" });
    expect(u.find((c) => c.id === "out-makan")).toMatchObject({ nama: "Makan siang", warna: "mint" });
    expect(() => updateCategory(base, "out-makan", { nama: "Transport" })).toThrow();
  });
  it("urutan: naik/turun menukar tetangga dan berhenti di tepi", () => {
    const up = moveCategory(base, "out-transport", -1);
    expect(activeCategories(up, "out").map((c) => c.nama).slice(0, 2)).toEqual(["Transport", "Makan"]);
    expect(moveCategory(up, "out-transport", -1)).toBe(up);
    const down = moveCategory(base, "out-lainnya", 1);
    expect(down).toBe(base);
    // tipe lain tidak terpengaruh
    expect(activeCategories(up, "in").map((c) => c.nama)).toEqual(["Gaji", "Bonus", "Freelance", "Hadiah", "Lainnya"]);
  });
  it("hapus: dipakai = arsip (data lama tetap), belum dipakai = hapus, Lainnya tidak bisa", () => {
    const used = removeCategory(base, "out-makan", true);
    expect(used.result).toBe("archived");
    expect(used.list.find((c) => c.id === "out-makan")).toMatchObject({ arsip: true, nama: "Makan" }); // nama dan warna tetap ada
    expect(activeCategories(used.list, "out").some((c) => c.id === "out-makan")).toBe(false);
    const unused = removeCategory(base, "out-hiburan", false);
    expect(unused.result).toBe("deleted");
    expect(unused.list.some((c) => c.id === "out-hiburan")).toBe(false);
    expect(() => removeCategory(base, "out-lainnya", false)).toThrow(/Lainnya/);
    expect(() => removeCategory(base, "in-lainnya", true)).toThrow();
    expect(() => setArchived(base, "out-lainnya", true)).toThrow();
    expect(setArchived(used.list, "out-makan", false).find((c) => c.id === "out-makan")!.arsip).toBe(false);
  });
});

describe("vault: normalisasi", () => {
  it("bawaan: saldo tersembunyi, kategori lengkap", () => {
    const v = defaultVault();
    expect(v.prefs.hideBalance).toBe(true);
    expect(v.categories).toHaveLength(12);
  });
  it("isi rusak/lama tidak melempar; Lainnya dipulihkan; nama dipangkas", () => {
    const n = normalizeVault({ v: 1, name: "  Viona  ", categories: [{ id: "x", nama: "Kopi", tipe: "out", warna: "salah", ikon: "salah", urutan: 0 }, 5, null] });
    expect(n.name).toBe("Viona");
    expect(n.categories.find((c) => c.id === "x")).toMatchObject({ warna: "lavender", ikon: "📦" });
    expect(n.categories.some((c) => c.id === "out-lainnya")).toBe(true);
    expect(n.categories.some((c) => c.id === "in-lainnya")).toBe(true);
    expect(normalizeVault(undefined).categories).toHaveLength(12);
    expect(normalizeVault({ name: "x".repeat(100) }).name).toHaveLength(40);
  });
});

describe("riwayat: pengelompokan, pencarian, filter", () => {
  const cats = defaultCategories();
  const list = [
    e({ id: "1", occurredOn: "2026-12-02", amt: 25000, note: "bakso enak", ts: "2026-12-02T12:00:00+07:00" }),
    e({ id: "2", occurredOn: "2026-12-02", amt: 5000, cat: "out-transport", note: "", ts: "2026-12-02T08:00:00+07:00" }),
    e({ id: "3", occurredOn: "2026-12-01", amt: 3000000, type: "in", cat: "in-gaji", note: "Gaji", ts: "2026-12-01T09:00:00+07:00" }),
  ];
  it("per hari, terbaru di atas, dengan total harian", () => {
    const g = groupByDay(list);
    expect(g.map((x) => x.date)).toEqual(["2026-12-02", "2026-12-01"]);
    expect(g[0].entries.map((x) => x.id)).toEqual(["1", "2"]);
    expect(g[0]).toMatchObject({ totalOut: 30000, totalIn: 0 });
    expect(g[1]).toMatchObject({ totalIn: 3000000, totalOut: 0 });
    expect(totals(list)).toEqual({ in: 3000000, out: 30000, saldo: 2970000 });
    expect(groupByDay([])).toEqual([]);
  });
  it("cari di catatan, nama kategori, dan nominal; filter tipe dan kategori", () => {
    const f = (query: string, cat = "all", type: "all" | "in" | "out" = "all") => filterEntries(list, { query, cat, type }, cats).map((x) => x.id);
    expect(f("BAKSO")).toEqual(["1"]);
    expect(f("transport")).toEqual(["2"]);
    expect(f("25.000")).toEqual(["1"]);
    expect(f("")).toEqual(["1", "2", "3"]);
    expect(f("", "all", "in")).toEqual(["3"]);
    expect(f("", "out-transport")).toEqual(["2"]);
    expect(f("tidak ada")).toEqual([]);
    expect(f("abc123")).toEqual([]); // hanya angka dari query yang dicocokkan ke nominal; "123" tidak ada
  });
  it("overlay antrean: put menimpa/menambah (pending), delete menyembunyikan", () => {
    const server = [e({ id: "a", amt: 1 }), e({ id: "b", amt: 2 })];
    const out = overlayPending(server, [e({ id: "b", amt: 20 }), e({ id: "c", amt: 3 })], new Set(["a"]));
    expect(out.map((x) => [x.id, x.amt, x.pending ?? false]).sort()).toEqual([["b", 20, true], ["c", 3, true]]);
    expect(overlayPending(server, [], new Set()).every((x) => !x.pending)).toBe(true);
    expect(overlayPending(server, [e({ id: "d" })], new Set(["d"])).some((x) => x.id === "d")).toBe(false);
  });
});

describe("CSV (ekspor di perangkat)", () => {
  const cats = defaultCategories();
  it("kolom, urutan naik, kutip, dan BOM", () => {
    const csv = entriesToCsv(
      [
        e({ occurredOn: "2026-12-02", amt: 25000, note: 'bakso, "enak"', ts: "2026-12-02T12:30:00+07:00" }),
        e({ occurredOn: "2026-12-01", amt: 3000000, type: "in", cat: "in-gaji", note: "Gaji\nbulanan" }),
      ],
      cats,
    );
    expect(csv.startsWith("﻿Tanggal,Waktu,Tipe,Kategori,Jumlah (Rp),Catatan\r\n")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[1]).toContain("2026-12-01");
    expect(csv).toContain('Pemasukan,Gaji,3000000,"Gaji\nbulanan"');
    expect(csv).toContain('"bakso, ""enak"""');
    expect(csv).toContain("2026-12-02,12:30,Pengeluaran,Makan,25000");
  });
  it("mencegah CSV injection (= + - @)", () => {
    const csv = entriesToCsv([e({ note: "=HYPERLINK(\"http://jahat\")" }), e({ note: "+1+1" }), e({ note: "-2" }), e({ note: "@SUM(A1)" })], cats);
    for (const bad of ["=HYPERLINK", "+1+1", "-2", "@SUM"]) {
      expect(csv).not.toMatch(new RegExp(`,"?${bad.replace(/[+()@=]/g, "\\$&")}`));
      expect(csv).toContain(`'${bad}`);
    }
  });
  it("kategori tak dikenal memakai id apa adanya", () => {
    expect(entriesToCsv([e({ cat: "c-hilang" })], cats)).toContain("c-hilang");
  });
});
