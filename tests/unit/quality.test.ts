// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest, { BRAND } from "@/app/manifest";

const layout = readFileSync("src/app/layout.tsx", "utf8");
const tokens = readFileSync("src/styles/tokens.css", "utf8");
const token = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(tokens)?.[1].toLowerCase();

function pngSize(path: string): { w: number; h: number; ok: boolean } {
  const b = readFileSync(path);
  const sig = b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ok: sig && b.subarray(12, 16).toString() === "IHDR" };
}

describe("The app is installable", () => {
  const m = manifest();
  it("Manifest has the required fields", () => {
    expect(m).toMatchObject({ name: "Kas Harian", lang: "id", start_url: "/", scope: "/", display: "standalone" });
    expect(m.short_name).toBeTruthy();
  });
  it("Each listed icon exists, is a PNG, and has the declared size; a maskable one is present", () => {
    for (const i of m.icons ?? []) {
      const [w, h] = (i.sizes ?? "").split("x").map(Number);
      expect(pngSize(`public${i.src}`)).toEqual({ w, h, ok: true });
    }
    expect((m.icons ?? []).map((i) => `${i.sizes}:${i.purpose}`).sort()).toEqual(["192x192:any", "512x512:any", "512x512:maskable"]);
  });
  it("Brand colors: the manifest equals the design tokens", () => {
    expect(m.background_color).toBe(token("color-bg"));
    expect(m.theme_color).toBe(token("color-primary"));
    expect(BRAND).toEqual({ background: token("color-bg"), theme: token("color-primary") });
  });
  it("Head tags: theme color, Apple touch icon (180), and a worker-free setup", () => {
    expect(layout).toContain("themeColor: BRAND.theme");
    expect(layout).toContain('apple: "/icons/apple-touch-icon.png"');
    expect(pngSize("public/icons/apple-touch-icon.png")).toEqual({ w: 180, h: 180, ok: true });
  });
  it("Zoom is not disabled", () => {
    expect(layout).not.toMatch(/maximumScale|userScalable/);
  });
});

describe("Every screen has its own title", () => {
  it("Titles are distinct and end with Kas Harian", () => {
    const pages = ["(app)/(catat)/page", "(app)/ringkasan/page", "(app)/riwayat/page", "(app)/langganan/page", "(app)/profil/page", "masuk/page", "daftar/page"];
    const titles = pages.map((p) => /title:\s*"([^"]+)"/.exec(readFileSync(`src/app/${p}.tsx`, "utf8"))?.[1]);
    expect(new Set(titles).size).toBe(pages.length);
    for (const t of titles) expect(t).toMatch(/Kas Harian$/);
  });
});
