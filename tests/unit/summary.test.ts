import { describe, expect, it } from "vitest";
import { defaultCategories } from "@/lib/domain/categories";
import type { Entry } from "@/lib/domain/history";
import { formatRupiah } from "@/lib/domain/money";
import {
  OTHER_ID,
  biggestSpend,
  dailyExpenses,
  elapsedDays,
  evaluateAlerts,
  expenseByCategory,
  markAlerts,
  monthlyComparison,
  roundPercents,
  targetStatus,
  totalsByType,
} from "@/lib/domain/summary";
import { defaultVault, normalizeVault } from "@/lib/domain/vault-model";

const cats = defaultCategories();
let n = 0;
const e = (over: Partial<Entry> = {}): Entry => ({ id: `e${++n}`, occurredOn: "2026-12-10", amt: 1000, type: "out", cat: "out-makan", note: "", ts: "2026-12-10T12:00:00+07:00", ...over });
const d = (y: number, m: number, day: number, h = 12, min = 0) => new Date(y, m - 1, day, h, min, 0);

describe("persen dibulatkan jumlahnya tepat 100", () => {
  it("sisa terbesar", () => {
    expect(roundPercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(roundPercents([50, 50])).toEqual([50, 50]);
    expect(roundPercents([100])).toEqual([100]);
    expect(roundPercents([0, 0])).toEqual([0, 0]);
    expect(roundPercents([])).toEqual([]);
    for (const vals of [[3, 3, 3, 1], [7, 1, 1, 1, 1, 1], [1, 2, 3, 4, 5, 6, 7]]) expect(roundPercents(vals).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

describe("pengeluaran per kategori (donat)", () => {
  it("bulan kosong: tidak ada irisan, total 0, kalimat paling boros hilang", () => {
    expect(expenseByCategory([], cats)).toEqual({ slices: [], total: 0 });
    expect(biggestSpend([], cats)).toBeNull();
    expect(biggestSpend([e({ type: "in", cat: "in-gaji", amt: 5000000 })], cats)).toBeNull(); // pemasukan saja bukan pengeluaran
  });

  it("satu kategori = satu irisan 100%", () => {
    const r = expenseByCategory([e({ amt: 25000 }), e({ amt: 5000 })], cats);
    expect(r.total).toBe(30000);
    expect(r.slices).toEqual([{ id: "out-makan", nama: "Makan", warna: "peach", amt: 30000, pct: 100 }]);
    expect(biggestSpend([e({ amt: 25000 }), e({ amt: 5000 })], cats)).toEqual({ nama: "Makan", amt: 30000, pct: 100 });
  });

  it("5 teratas + 'Kategori lain' (sisa digabung); jumlah irisan = total; persen = 100", () => {
    const list = [
      e({ cat: "out-makan", amt: 700 }),
      e({ cat: "out-transport", amt: 600 }),
      e({ cat: "out-belanja", amt: 500 }),
      e({ cat: "out-tagihan", amt: 400 }),
      e({ cat: "out-hiburan", amt: 300 }),
      e({ cat: "out-kesehatan", amt: 200 }),
      e({ cat: "out-lainnya", amt: 100 }),
    ];
    const r = expenseByCategory(list, cats);
    expect(r.slices.map((s) => s.nama)).toEqual(["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kategori lain"]);
    const other = r.slices.at(-1)!;
    expect(other.id).toBe(OTHER_ID);
    expect(other.amt).toBe(300); // Kesehatan 200 + Lainnya 100
    expect(r.slices.reduce((a, s) => a + s.amt, 0)).toBe(r.total);
    expect(r.slices.reduce((a, s) => a + s.pct, 0)).toBe(100);
    expect(r.total).toBe(2800);
  });

  it("tepat 5 kategori: tanpa irisan gabungan; seri diurut nama; pemasukan diabaikan", () => {
    const list = ["out-makan", "out-transport", "out-belanja", "out-tagihan", "out-hiburan"].map((cat) => e({ cat, amt: 100 }));
    const r = expenseByCategory([...list, e({ type: "in", cat: "in-gaji", amt: 99999 })], cats);
    expect(r.slices).toHaveLength(5);
    expect(r.slices.map((s) => s.nama)).toEqual(["Belanja", "Hiburan", "Makan", "Tagihan", "Transport"]);
    expect(r.total).toBe(500);
  });

  it("kategori tak dikenal tidak membuat galat", () => {
    expect(expenseByCategory([e({ cat: "c-hilang", amt: 10 })], cats).slices[0].nama).toBe("Tanpa kategori");
  });

  it("paling boros dari data nyata", () => {
    const r = biggestSpend([e({ cat: "out-makan", amt: 50000 }), e({ cat: "out-transport", amt: 20000 }), e({ cat: "out-belanja", amt: 1000 })], cats)!;
    expect(r).toEqual({ nama: "Makan", amt: 50000, pct: 70 });
  });
});

describe("pengeluaran harian", () => {
  it("bulan kosong: semua hari 0, rata-rata 0; Februari kabisat 29 hari", () => {
    const r = dailyExpenses([], "2028-02", d(2028, 2, 29));
    expect(r.days).toHaveLength(29);
    expect(r.total).toBe(0);
    expect(r.average).toBe(0);
    expect(dailyExpenses([], "2026-02", d(2026, 3, 5)).days).toHaveLength(28);
  });

  it("jumlah per hari, hari depan ditandai, rata-rata = total / hari berjalan", () => {
    const list = [e({ occurredOn: "2026-12-01", amt: 10000 }), e({ occurredOn: "2026-12-01", amt: 5000 }), e({ occurredOn: "2026-12-04", amt: 30000 }), e({ occurredOn: "2026-11-30", amt: 99999 }), e({ type: "in", occurredOn: "2026-12-02", amt: 777 })];
    const r = dailyExpenses(list, "2026-12", d(2026, 12, 4));
    expect(r.days[0]).toMatchObject({ day: 1, amt: 15000, future: false });
    expect(r.days[3]).toMatchObject({ day: 4, amt: 30000, future: false });
    expect(r.days[4]).toMatchObject({ day: 5, future: true });
    expect(r.total).toBe(45000);
    expect(r.elapsed).toBe(4);
    expect(r.average).toBe(11250);
  });

  it("bulan lalu memakai semua hari; bulan depan 0 hari", () => {
    const list = [e({ occurredOn: "2026-11-10", amt: 3000 })];
    expect(dailyExpenses(list, "2026-11", d(2026, 12, 15)).average).toBe(100); // 3000 / 30
    expect(dailyExpenses([], "2027-01", d(2026, 12, 15))).toMatchObject({ elapsed: 0, average: 0 });
  });

  it("zona waktu: hari berjalan memakai tanggal LOKAL (tepat sebelum dan sesudah tengah malam)", () => {
    expect(elapsedDays("2026-11", d(2026, 11, 30, 23, 59))).toBe(30);
    expect(elapsedDays("2026-12", d(2026, 12, 1, 0, 0))).toBe(1);
    expect(elapsedDays("2026-11", d(2026, 12, 1, 0, 0))).toBe(30); // sudah bulan lalu
    expect(elapsedDays("2026-12", d(2026, 11, 30, 23, 59))).toBe(0); // belum mulai
  });
});

describe("pemasukan vs pengeluaran 6 bulan", () => {
  it("melewati pergantian tahun; bulan tanpa data = 0", () => {
    const by = { "2026-01": [e({ type: "in", cat: "in-gaji", amt: 5000, occurredOn: "2026-01-05" }), e({ amt: 2000, occurredOn: "2026-01-06" })], "2025-11": [e({ amt: 700, occurredOn: "2025-11-01" })] };
    const r = monthlyComparison(by, "2026-02");
    expect(r.map((x) => x.month)).toEqual(["2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(r[2]).toEqual({ month: "2025-11", in: 0, out: 700 });
    expect(r[4]).toEqual({ month: "2026-01", in: 5000, out: 2000 });
    expect(r[5]).toEqual({ month: "2026-02", in: 0, out: 0 });
    expect(r[0]).toEqual({ month: "2025-09", in: 0, out: 0 });
  });

  it("totalsByType", () => {
    expect(totalsByType([e({ amt: 100 }), e({ type: "in", amt: 300 })])).toEqual({ in: 300, out: 100, saldo: 200 });
    expect(totalsByType([])).toEqual({ in: 0, out: 0, saldo: 0 });
  });
});

describe("target bulanan, jatah harian, perkiraan (PRD 8.6)", () => {
  const now = d(2026, 12, 10); // hari ke-10 dari 31

  it("target 0, kosong, atau negatif = tidak ada target", () => {
    expect(targetStatus(0, 5000, "2026-12", now)).toBeNull();
    expect(targetStatus(undefined, 5000, "2026-12", now)).toBeNull();
    expect(targetStatus(-5, 5000, "2026-12", now)).toBeNull();
  });

  it("terpakai / target, sisa, sisa hari (termasuk hari ini), jatah harian tersisa", () => {
    const s = targetStatus(310000, 100000, "2026-12", now)!;
    expect(s).toMatchObject({ ratio: 100000 / 310000, remaining: 210000, over: false, daysLeft: 22 });
    expect(s.dailyAllowance).toBe(Math.floor(210000 / 22));
  });

  it("hari pertama: 31 hari tersisa; hari terakhir: 1 hari", () => {
    expect(targetStatus(100000, 0, "2026-12", d(2026, 12, 1))!.daysLeft).toBe(31);
    expect(targetStatus(100000, 0, "2026-12", d(2026, 12, 31))!.daysLeft).toBe(1);
    expect(targetStatus(100000, 40000, "2026-12", d(2026, 12, 31))!.dailyAllowance).toBe(60000);
  });

  it("terlewati: sisa negatif, jatah harian 0 (tidak pernah negatif)", () => {
    const s = targetStatus(100000, 130000, "2026-12", now)!;
    expect(s.over).toBe(true);
    expect(s.remaining).toBe(-30000);
    expect(s.dailyAllowance).toBe(0);
    expect(s.ratio).toBeCloseTo(1.3);
  });

  it("perkiraan akhir bulan hanya mulai hari ke-5 dan hanya bulan berjalan", () => {
    expect(targetStatus(100000, 90000, "2026-12", d(2026, 12, 4))!.forecast).toBeNull();
    const s = targetStatus(100000, 50000, "2026-12", d(2026, 12, 5))!;
    expect(s.forecast).toBe(Math.round((50000 / 5) * 31)); // 310.000
    expect(s.forecastOver).toBe(true);
    expect(targetStatus(1000000, 50000, "2026-12", d(2026, 12, 5))!.forecastOver).toBe(false);
    const past = targetStatus(100000, 90000, "2026-11", d(2026, 12, 20))!;
    expect(past.forecast).toBeNull();
    expect(past.daysLeft).toBe(0);
    expect(past.dailyAllowance).toBeNull();
  });

  it("target tetap berlaku di bulan berikutnya (nilai yang sama dipakai)", () => {
    expect(targetStatus(500000, 0, "2027-01", d(2027, 1, 2))!.target).toBe(500000);
  });
});

describe("peringatan 80% dan 100% sekali per bulan", () => {
  const fmt = formatRupiah;
  const run = (spent: number, shown: string[] = [], target = 100000, now = d(2026, 12, 3)) =>
    evaluateAlerts({ scope: "total", status: targetStatus(target, spent, "2026-12", now), shown, fmt });

  it("di bawah 80% tidak ada peringatan; tepat 80% memperingatkan dengan sisa", () => {
    expect(run(79999).messages).toEqual([]);
    const r = run(80000);
    expect(r.messages).toEqual(["Hampir sampai target: sisa Rp 20.000"]);
    expect(r.mark).toEqual(["80"]);
  });

  it("ambang yang sama tidak diulang bulan itu", () => {
    expect(run(85000, ["80"]).messages).toEqual([]);
    expect(run(99000, ["80"]).messages).toEqual([]);
  });

  it("100%: 'Target terlewati Rp X'; tepat di target punya kalimat sendiri; tidak diulang", () => {
    expect(run(130000, ["80"]).messages).toEqual(["Target terlewati Rp 30.000"]);
    expect(run(100000).messages).toEqual(["Pengeluaran tepat di target"]);
    expect(run(130000, ["80", "100"]).messages).toEqual([]);
    expect(run(250000, ["80", "100"]).messages).toEqual([]);
  });

  it("melompati dua ambang sekaligus: hanya yang tertinggi ditampilkan, keduanya ditandai", () => {
    const r = run(120000);
    expect(r.messages).toEqual(["Target terlewati Rp 20.000"]);
    expect(r.mark.sort()).toEqual(["100", "80"]);
  });

  it("catatan lembut perkiraan melebihi target: sekali, dan tidak bersamaan dengan ambang lain", () => {
    const now = d(2026, 12, 10);
    const r = evaluateAlerts({ scope: "total", status: targetStatus(100000, 50000, "2026-12", now), shown: [], fmt });
    expect(r.messages).toHaveLength(1);
    expect(r.messages[0]).toContain("Dengan laju sekarang");
    expect(r.mark).toEqual(["fc"]);
    expect(evaluateAlerts({ scope: "total", status: targetStatus(100000, 50000, "2026-12", now), shown: ["fc"], fmt }).messages).toEqual([]);
    // di atas 80%: ambang yang tampil, bukan perkiraan
    const hi = evaluateAlerts({ scope: "total", status: targetStatus(100000, 85000, "2026-12", now), shown: [], fmt });
    expect(hi.messages).toEqual(["Hampir sampai target: sisa Rp 15.000"]);
  });

  it("nada tidak menghakimi (tanpa kata keras)", () => {
    const all = [run(80000), run(130000), run(100000)].flatMap((r) => r.messages).join(" ").toLowerCase();
    for (const bad of ["boros", "gagal", "bahaya", "!"]) expect(all).not.toContain(bad);
  });

  it("tanpa target: tidak ada peringatan", () => {
    expect(evaluateAlerts({ scope: "total", status: null, shown: [], fmt }).messages).toEqual([]);
  });

  it("per kategori: kunci dan label terpisah dari total", () => {
    const st = targetStatus(50000, 45000, "2026-12", d(2026, 12, 3));
    const r = evaluateAlerts({ scope: "out-makan", label: "Makan", status: st, shown: ["80"], fmt }); // '80' milik total
    expect(r.messages).toEqual(["Makan: Hampir sampai target: sisa Rp 5.000"]);
    expect(r.mark).toEqual(["c:out-makan:80"]);
    expect(evaluateAlerts({ scope: "out-makan", label: "Makan", status: st, shown: ["c:out-makan:80"], fmt }).messages).toEqual([]);
  });

  it("pergantian bulan: penanda dikunci per bulan, jadi bulan baru memperingatkan lagi dengan target yang sama", () => {
    let shown = markAlerts({}, "2026-11", ["80", "100"]);
    expect(shown["2026-11"]).toEqual(["80", "100"]);
    const dec = evaluateAlerts({ scope: "total", status: targetStatus(100000, 90000, "2026-12", d(2026, 12, 3)), shown: shown["2026-12"] ?? [], fmt });
    expect(dec.messages).toEqual(["Hampir sampai target: sisa Rp 10.000"]);
    shown = markAlerts(shown, "2026-12", dec.mark);
    expect(shown["2026-12"]).toEqual(["80"]);
    expect(shown["2026-11"]).toEqual(["80", "100"]);
  });
});

describe("penanda peringatan di vault", () => {
  it("menggabungkan tanpa duplikat, mengabaikan tanda kosong, dan membuang bulan lama (simpan 4 bulan)", () => {
    const base = { "2026-12": ["80"] };
    expect(markAlerts(base, "2026-12", [])).toBe(base);
    expect(markAlerts(base, "2026-12", ["80", "100"])["2026-12"]).toEqual(["80", "100"]);
    const old = { "2026-06": ["80"], "2026-09": ["80"], "2026-10": ["80"], "2026-11": ["100"] };
    const r = markAlerts(old, "2026-12", ["80"]);
    expect(Object.keys(r).sort()).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
  });
});

describe("vault: field target", () => {
  it("bawaan: tanpa target; isi rusak dibersihkan; target kategori hanya untuk kategori pengeluaran yang ada", () => {
    expect(defaultVault()).toMatchObject({ target: 0, catTargets: {}, alerts: {} });
    const v = normalizeVault({ target: 1500000, catTargets: { "out-makan": 400000, "in-gaji": 5, "out-hilang": 7, "out-transport": -3, "out-belanja": 1.5 }, alerts: { "2026-12": ["80", 5], buruk: ["x"] } });
    expect(v.target).toBe(1500000);
    expect(v.catTargets).toEqual({ "out-makan": 400000 });
    expect(v.alerts).toEqual({ "2026-12": ["80"] });
    expect(normalizeVault({ target: "banyak" }).target).toBe(0);
    expect(normalizeVault({ target: -1 }).target).toBe(0);
    expect(normalizeVault({ target: 1.5 }).target).toBe(0);
    expect(normalizeVault(undefined).alerts).toEqual({});
  });
});
