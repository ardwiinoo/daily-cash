// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { type Category, defaultCategories, editCategory, placeCategory, sorted } from "@/lib/domain/categories";
import { toneFor } from "@/lib/domain/look";
import { FALLBACK_ICON, ICON_GROUPS, iconFor, ICONS, searchIcons } from "@/lib/icons/list";
import { SHAPES } from "@/lib/icons/shapes";

let k = 0;
const fresh = () => defaultCategories(() => `c${String(++k).padStart(7, "0")}`);
const names = (l: Category[], type = "out") => sorted(l).filter((c) => c.type === type).map((c) => c.name);
const found = (q: string) => searchIcons(q).flatMap((g) => g.icons.map((i) => i.key));

describe("Every category has an icon and a color", () => {
  it("Existing account: default categories have fitting icons, and neighbors have different colors", () => {
    const l = fresh();
    expect(iconFor(l[0])).toBe("utensils");
    expect(iconFor(l[1])).toBe("bus");
    for (const c of l) expect(iconFor(c), c.name).not.toBe(FALLBACK_ICON);
    expect(toneFor(l, l[0].id)).not.toBe(toneFor(l, l[1].id));
    expect(iconFor({ name: "Zzz" })).toBe(FALLBACK_ICON);
  });
  it("Unknown icon from a newer version: the default is shown and the stored name survives a rename", () => {
    const l = fresh().map((c, i) => (i === 0 ? { ...c, icon: "robot-9", color: "neon" } : c));
    expect(iconFor(l[0])).toBe("utensils");
    expect(toneFor(l, l[0].id)).toBe("mint");
    const r = editCategory(l, l[0].id, { name: "Jajan" });
    expect(r.ok && r.value[0]).toMatchObject({ name: "Jajan", icon: "robot-9", color: "neon" });
  });
  it("Sorting does not change a default color", () => {
    const l = fresh();
    const before = toneFor(l, l[4].id);
    const r = placeCategory(l, l[4].id, l[0].id);
    expect(r.ok && toneFor(r.value, l[4].id)).toBe(before);
  });
});

describe("Icons can be searched in Indonesian", () => {
  it("Every icon has a shape, a name, and words; keys and names are unique", () => {
    expect(ICONS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(ICONS.map((i) => i.key)).size).toBe(ICONS.length);
    expect(new Set(ICONS.map((i) => i.name)).size).toBe(ICONS.length);
    for (const i of ICONS) expect([!!SHAPES[i.key], !!i.name, !!i.words], i.key).toEqual([true, true, true]);
    expect(SHAPES[FALLBACK_ICON]).toBeTruthy();
  });
  it("Every shape looks like the icon it was made from", async () => {
    const draw = (svg: string) => sharp(Buffer.from(svg), { density: 192 }).resize(48, 48).flatten({ background: "#ffffff" }).grayscale().raw().toBuffer();
    for (const { key } of ICONS) {
      const original = readFileSync(`node_modules/lucide-static/icons/${key}.svg`, "utf8").replace("currentColor", "#000000");
      const inner = `<path d="${SHAPES[key]}"/>`;
      const [a, b] = await Promise.all([draw(original), draw(`${original.slice(original.indexOf("<svg"), original.indexOf(">", original.indexOf("<svg")) + 1)}${inner}</svg>`)]);
      const off = a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 60 ? 1 : 0), 0);
      expect(off, key).toBeLessThan(30); // overlapping strokes blend a little differently; a wrong shape is hundreds off
    }
  });
  it("Search ignores case; a word without a match finds nothing; an empty search shows all", () => {
    expect(found("KOPI")).toContain("coffee");
    expect(found("bensin")).toContain("fuel");
    expect(found("qwerty")).toEqual([]);
    expect(found(" ")).toHaveLength(ICONS.length);
  });
});

describe("Icons for AI and digital tools", () => {
  it("Search: ai and chatgpt find the robot, in its own group", () => {
    expect(found("ai")).toContain("bot");
    expect(found("chatgpt")).toEqual(["bot"]);
    expect(ICON_GROUPS.find((g) => g.group === "AI dan digital")!.icons.map((i) => i.key)).toEqual(["bot", "brain-circuit", "wand-sparkles", "cpu", "message-square-text", "code"]);
  });
  it("Default: AI wins over the words around it, and only as a whole word", () => {
    expect(["Langganan AI", "ai", "Claude", "Langganan ChatGPT"].map((name) => iconFor({ name }))).toEqual(["bot", "bot", "bot", "bot"]);
    expect(["Langganan", "Air", "Laptop", "Kain"].map((name) => iconFor({ name }))).toEqual(["tv", "droplets", "laptop", "tag"]);
  });
});

describe("Order", () => {
  it("Drag over several places: to the first, to the last, and to its own place; the other type stays", () => {
    const l = fresh();
    const id = (n: string) => l.find((c) => c.name === n)!.id;
    const place = (a: string, b: string | null) => {
      const r = placeCategory(l, id(a), b && id(b));
      return r.ok ? r.value : [];
    };
    expect(names(place("Hiburan", "Makan"))).toEqual(["Hiburan", "Makan", "Transport", "Belanja", "Tagihan", "Kesehatan", "Lainnya"]);
    expect(names(place("Makan", null)).at(-1)).toBe("Makan");
    expect(place("Makan", "Transport")).toEqual(l);
    expect(names(place("Makan", null), "in")).toEqual(names(l, "in"));
  });
  it("Changed on another device: the added category is kept, and a missing neighbor means the end", () => {
    const l = [...fresh(), { id: "baru0000", name: "Kopi", type: "out" as const, order: 9, archived: false }];
    const r = placeCategory(l, "baru0000", l[0].id);
    expect(r.ok && names(r.value)[0]).toBe("Kopi");
    const gone = placeCategory(l, l[0].id, "hilang00");
    expect(gone.ok && names(gone.value).at(-1)).toBe("Makan");
  });
});

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name).replaceAll("\\", "/")]));
const source = files("src").filter((f) => /\.(css|tsx?)$/.test(f) && !f.includes("/generated/"));

describe("One main color on neutral surfaces", () => {
  it("No purple left in the frame: lavender only in the tokens and the category palette", () => {
    const hits = source.filter((f) => /lavender/i.test(readFileSync(f, "utf8")));
    expect(hits.sort()).toEqual(["src/components/palette.module.css", "src/lib/domain/look.ts", "src/styles/tokens.css"]);
  });
});

describe("Navigation fits the width", () => {
  it("The layout changes at 768 and 1024 px only", () => {
    const widths = source.filter((f) => f.endsWith(".css")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/\((?:min|max)-width:\s*([^)]+)\)/g)].map((m) => m[1]));
    expect(new Set(widths)).toEqual(new Set(["768px", "1024px"]));
  });
});
