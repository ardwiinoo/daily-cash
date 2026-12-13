import { describe, expect, it } from "vitest";
import { isValidDate } from "@/lib/domain/dates";
import { chargeDate, chargesIn, cleanSubs, dueEntries, upcomingIn, type Subscription } from "@/lib/domain/subscriptions";
import { daysBetween, nextCharge, perMonth } from "@/lib/domain/subscriptions-view";
import { defaultVault, normalizeVault } from "@/lib/domain/vault-model";
import { totals } from "@/lib/domain/history";

const sub = (p: Partial<Subscription> = {}): Subscription => ({ id: "s1", nama: "Netflix", amt: 54_000, cycle: "monthly", day: 5, month: 1, start: "2026-01-01", status: "active", cat: "out-tagihan", ...p });

describe("langganan: tanggal tagih", () => {
  it("bulanan: tanggal tetap; tanggal 31 memakai hari terakhir bulan pendek", () => {
    expect(chargeDate(sub({ day: 5 }), "2026-12")).toBe("2026-12-05");
    expect(chargeDate(sub({ day: 31 }), "2026-02")).toBe("2026-02-28");
    expect(chargeDate(sub({ day: 31 }), "2028-02")).toBe("2028-02-29"); // kabisat
    expect(chargeDate(sub({ day: 31 }), "2026-04")).toBe("2026-04-30");
  });
  it("tahunan: hanya di bulan yang sesuai", () => {
    const y = sub({ cycle: "yearly", month: 3, day: 10 });
    expect(chargeDate(y, "2026-03")).toBe("2026-03-10");
    expect(chargeDate(y, "2026-04")).toBeNull();
  });
});

describe("langganan: tagihan per bulan", () => {
  it("tidak ditagih sebelum tanggal mulai", () => {
    const s = sub({ start: "2026-12-10" });
    expect(chargesIn([s], "2026-12")).toHaveLength(0); // 5 Des < mulai 10 Des
    expect(chargesIn([s], "2027-01")).toHaveLength(1);
  });
  it("mulai di tengah bulan: tagihan bulan itu ikut bila tanggalnya >= mulai", () => {
    expect(chargesIn([sub({ day: 20, start: "2026-12-10" })], "2026-12")).toHaveLength(1);
  });
  it("berhenti: tagihan setelah `until` tidak dihitung, sebelumnya tetap", () => {
    const s = sub({ status: "ended", until: "2026-11-20" });
    expect(chargesIn([s], "2026-11")).toHaveLength(1); // 5 Nov <= 20 Nov: sudah terjadi
    expect(chargesIn([s], "2026-12")).toHaveLength(0);
    expect(chargesIn([sub({ status: "ended", until: "2026-11-03" })], "2026-11")).toHaveLength(0);
  });
  it("hanya yang jatuh tempo (<= hari ini) menjadi pengeluaran; sisanya 'akan datang'", () => {
    const a = sub({ id: "a", day: 5, amt: 10_000 });
    const b = sub({ id: "b", day: 20, amt: 30_000 });
    const due = dueEntries([a, b], "2026-12", "2026-12-13");
    expect(due.map((e) => e.id)).toEqual(["sub:a:2026-12-05"]);
    expect(due[0]).toMatchObject({ type: "out", amt: 10_000, cat: "out-tagihan", note: "Netflix", sub: true });
    expect(upcomingIn([a, b], "2026-12", "2026-12-13").map((c) => c.amt)).toEqual([30_000]);
    expect(dueEntries([a, b], "2026-12", "2026-12-20").map((e) => e.amt)).toEqual([10_000, 30_000]); // tepat hari tagih = sudah terpotong
  });
  it("saldo bisa minus: pemasukan kecil dikurangi tagihan", () => {
    const due = dueEntries([sub({ amt: 150_000 })], "2026-12", "2026-12-13");
    const t = totals([{ id: "x", occurredOn: "2026-12-01", amt: 100_000, type: "in", cat: "in-gaji", note: "", ts: "2026-12-01T08:00:00" }, ...due]);
    expect(t.saldo).toBe(-50_000);
  });
});

describe("langganan: tagihan berikutnya dan ringkasan", () => {
  it("berikutnya: bulan ini bila belum lewat, kalau sudah lewat bulan depan, tahun depan untuk tahunan", () => {
    expect(nextCharge(sub({ day: 20 }), "2026-12-13")).toBe("2026-12-20");
    expect(nextCharge(sub({ day: 5 }), "2026-12-13")).toBe("2027-01-05");
    expect(nextCharge(sub({ day: 13 }), "2026-12-13")).toBe("2026-12-13"); // hari ini
    expect(nextCharge(sub({ cycle: "yearly", month: 3, day: 10 }), "2026-12-13")).toBe("2027-03-10");
    expect(nextCharge(sub({ status: "ended", until: "2026-11-01" }), "2026-12-13")).toBeNull();
  });
  it("selisih hari dan setara per bulan", () => {
    expect(daysBetween("2026-12-13", "2026-12-20")).toBe(7);
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(perMonth(sub({ cycle: "yearly", amt: 1_200_000 }))).toBe(100_000);
    expect(perMonth(sub({ amt: 54_000 }))).toBe(54_000);
  });
});

describe("langganan: isi vault dari dekripsi", () => {
  it("vault lama tanpa langganan tetap valid", () => {
    expect(normalizeVault({ v: 1, name: "A" }).subs).toEqual([]);
    expect(defaultVault().subs).toEqual([]);
  });
  it("membuang data rusak dan membatasi isi, tanpa melempar", () => {
    const bad = [null, 5, { id: 1 }, { id: "a", nama: " ", amt: 1, day: 1, start: "2026-01-01" }, { id: "b", nama: "X", amt: -5, day: 1, start: "2026-01-01" }, { id: "c", nama: "X", amt: 1, day: 32, start: "2026-01-01" }, { id: "d", nama: "X", amt: 1, day: 1, start: "2026-13-45" }];
    expect(cleanSubs(bad, isValidDate)).toEqual([]);
    expect(cleanSubs("bukan array", isValidDate)).toEqual([]);
    const ok = cleanSubs([{ id: "ok", nama: "  Spotify  ", amt: 55_000, day: 15, start: "2026-01-01", cycle: "aneh", status: "ended", until: "bukan tanggal" }], isValidDate);
    expect(ok[0]).toMatchObject({ nama: "Spotify", cycle: "monthly", status: "ended", until: undefined, cat: "out-tagihan" });
    expect(ok[0].amt).toBe(55_000);
  });
  it("langganan berhenti tanpa tanggal berhenti tidak pernah menagih", () => {
    const s = cleanSubs([{ id: "e", nama: "Lama", amt: 1000, day: 1, start: "2026-01-01", status: "ended" }], isValidDate);
    expect(chargesIn(s, "2026-12")).toHaveLength(0);
  });
});
