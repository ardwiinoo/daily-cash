// @vitest-environment node
import { describe, expect, it } from "vitest";
import { activeFor, addCategory, archiveCategory, defaultCategories, MAX_CATEGORIES, moveCategory, newCategoryId, renameCategory, restoreCategory, type Category } from "@/lib/domain/categories";
import { defaultVault, parseVault } from "@/lib/domain/vault-model";

let n = 0;
const ids = () => `id${String(++n).padStart(6, "0")}`;
const fresh = () => defaultCategories(ids);
const must = <T,>(r: { ok: true; value: T } | { ok: false; reason: string }) => {
  if (!r.ok) throw new Error(r.reason);
  return r.value;
};

describe("Categories live in the vault", () => {
  it("Defaults for a new vault: 7 expense and 2 income with unique ids and order 0..8", () => {
    const c = fresh();
    expect(c.filter((x) => x.type === "out").map((x) => x.name)).toEqual(["Makan", "Transport", "Belanja", "Tagihan", "Hiburan", "Kesehatan", "Lainnya"]);
    expect(c.filter((x) => x.type === "in").map((x) => x.name)).toEqual(["Gaji", "Lainnya masuk"]);
    expect(new Set(c.map((x) => x.id)).size).toBe(9);
    expect(c.map((x) => x.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("ids are 8 base36 characters and unique per call", () => {
    const a = newCategoryId();
    expect(a).toMatch(/^[0-9a-z]{8}$/);
    expect(newCategoryId()).not.toBe(a);
  });
  it("keeps unknown vault fields and refuses a wrong shape", () => {
    const v = { ...defaultVault(ids), target: 3_000_000, future: { a: 1 } };
    const parsed = parseVault(JSON.parse(JSON.stringify(v)))!;
    expect(parsed.target).toBe(3_000_000);
    expect(parsed.future).toEqual({ a: 1 });
    expect(parseVault({ v: 2 })).toBeNull();
    expect(parseVault({ v: 1, name: "", categories: [{ id: 1 }] })).toBeNull();
    expect(parseVault(null)).toBeNull();
  });
});

describe("Add and rename categories", () => {
  it("Add: appears at the end of the expense chips", () => {
    const list = must(addCategory(fresh(), { name: "  Kopi ", type: "out" }, "kopi0001"));
    const active = activeFor(list, "out");
    expect(active[active.length - 1].name).toBe("Kopi");
  });
  it("Duplicate name is refused (case-insensitive) for the same type only", () => {
    const base = fresh();
    expect(addCategory(base, { name: "makan", type: "out" }, "x").ok).toBe(false);
    expect(addCategory(base, { name: "makan", type: "in" }, "x").ok).toBe(true);
    expect(addCategory(base, { name: "Gaji", type: "both" }, "x").ok).toBe(false);
  });
  it("Refuses empty and too long names", () => {
    expect(addCategory(fresh(), { name: "  ", type: "out" }, "x")).toEqual({ ok: false, reason: "empty" });
    expect(addCategory(fresh(), { name: "x".repeat(21), type: "out" }, "x")).toEqual({ ok: false, reason: "too_long" });
    expect(addCategory(fresh(), { name: "x".repeat(20), type: "out" }, "x").ok).toBe(true);
  });
  it("Rename keeps the id so history keeps its category", () => {
    const list = fresh();
    const makan = list[0];
    const renamed = must(renameCategory(list, makan.id, "Makan & minum"));
    expect(renamed.find((c) => c.id === makan.id)!.name).toBe("Makan & minum");
    expect(renameCategory(list, makan.id, "Transport").ok).toBe(false);
    expect(renameCategory(list, makan.id, "makan").ok).toBe(true); // same category, case change
  });
  it("Limit: the 31st category is refused", () => {
    let list: Category[] = [];
    for (let i = 0; i < MAX_CATEGORIES; i++) list = must(addCategory(list, { name: `K${i}`, type: "out" }, `id${i}`));
    expect(addCategory(list, { name: "Lagi", type: "out" }, "z")).toEqual({ ok: false, reason: "limit" });
  });
});

describe("Archive instead of delete", () => {
  it("Archive hides it for new entries only; the category stays in the list", () => {
    const list = fresh();
    const hiburan = list.find((c) => c.name === "Hiburan")!;
    const next = must(archiveCategory(list, hiburan.id));
    expect(activeFor(next, "out").some((c) => c.id === hiburan.id)).toBe(false);
    expect(next.find((c) => c.id === hiburan.id)!.name).toBe("Hiburan");
    expect(next).toHaveLength(list.length);
  });
  it("Restore puts it back at its old position", () => {
    const list = fresh();
    const hiburan = list.find((c) => c.name === "Hiburan")!;
    const restored = must(restoreCategory(must(archiveCategory(list, hiburan.id)), hiburan.id));
    expect(activeFor(restored, "out").map((c) => c.name)).toEqual(activeFor(list, "out").map((c) => c.name));
  });
  it("The last active category of a type cannot be archived", () => {
    let list = fresh();
    const gaji = list.find((c) => c.name === "Gaji")!;
    const lain = list.find((c) => c.name === "Lainnya masuk")!;
    list = must(archiveCategory(list, lain.id));
    expect(archiveCategory(list, gaji.id)).toEqual({ ok: false, reason: "last_active" });
  });
  it("Restore refuses a duplicate active name", () => {
    let list = fresh();
    const lainnya = list.find((c) => c.name === "Lainnya")!;
    list = must(archiveCategory(list, lainnya.id));
    list = must(addCategory(list, { name: "Lainnya", type: "out" }, "dup00001"));
    expect(restoreCategory(list, lainnya.id)).toEqual({ ok: false, reason: "duplicate" });
  });
});

describe("Order", () => {
  it("Move up: the third active expense category becomes second", () => {
    const list = fresh();
    const third = activeFor(list, "out")[2];
    const next = must(moveCategory(list, third.id, "up"));
    expect(activeFor(next, "out").map((c) => c.name).slice(0, 3)).toEqual(["Makan", "Belanja", "Transport"]);
  });
  it("Move down, and the edges do nothing", () => {
    const list = fresh();
    const first = activeFor(list, "out")[0];
    expect(must(moveCategory(list, first.id, "up"))).toEqual(list);
    const down = must(moveCategory(list, first.id, "down"));
    expect(activeFor(down, "out")[1].id).toBe(first.id);
    const last = activeFor(list, "out").at(-1)!;
    expect(must(moveCategory(list, last.id, "down"))).toEqual(list);
  });
  it("Moving never touches the other type's order", () => {
    const list = fresh();
    const next = must(moveCategory(list, activeFor(list, "out")[1].id, "up"));
    expect(activeFor(next, "in").map((c) => c.order)).toEqual(activeFor(list, "in").map((c) => c.order));
  });
});
