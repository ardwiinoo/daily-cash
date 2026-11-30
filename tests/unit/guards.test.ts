import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

function walk(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const appFiles = walk(path.join(root, "src")).filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes(`${path.sep}generated${path.sep}`));

describe("pagar PRD (fase 1)", () => {
  it("viewport tidak mematikan zoom (PRD 9.2)", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).not.toMatch(/maximumScale/);
    expect(layout).not.toMatch(/userScalable/);
  });

  it("tidak ada alert/confirm/prompt bawaan peramban", () => {
    for (const f of appFiles.filter((x) => /\.tsx?$/.test(x))) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/\b(window\.)?(alert|confirm|prompt)\s*\(/);
    }
  });

  it("jejak Scan AI/Gemini sudah hilang dari kode dan dependensi", () => {
    const pkg = read("package.json");
    expect(pkg).not.toMatch(/generative-ai/);
    for (const f of appFiles) expect(readFileSync(f, "utf8"), f).not.toMatch(/gemini|scanReceipt/i);
    expect(read("prisma/schema.prisma")).not.toMatch(/gemini/i);
  });

  it("tidak ada ukuran font di bawah 12 px di CSS", () => {
    for (const f of appFiles.filter((x) => x.endsWith(".css"))) {
      const css = readFileSync(f, "utf8");
      for (const m of css.matchAll(/font-size:\s*([\d.]+)(px|rem)/g)) {
        const px = m[2] === "rem" ? parseFloat(m[1]) * 16 : parseFloat(m[1]);
        expect(px, `${f}: ${m[0]}`).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it("komponen memakai token, bukan warna heksa acak", () => {
    for (const f of appFiles.filter((x) => /\.(tsx?|css)$/.test(x) && !x.endsWith("tokens.css"))) {
      const text = readFileSync(f, "utf8");
      if (f.endsWith("layout.tsx")) continue; // themeColor metadata wajib heksa
      expect(text, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('tidak ada jalur lama: tanpa server action, tanpa userCode/userId dari klien', () => {
    for (const f of appFiles.filter((x) => /\.tsx?$/.test(x))) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/['"]use server['"]/);
      expect(text, f).not.toMatch(/userCode/);
    }
  });

  it('daftar rute API terkunci: rute baru harus ditambahkan ke tes IDOR dulu', () => {
    const routes = walk(path.join(root, 'src/app/api'))
      .filter((f) => f.endsWith('route.ts'))
      .map((f) => path.relative(path.join(root, 'src/app/api'), f).split(path.sep).join('/'))
      .sort();
    expect(routes).toEqual([
      'account/route.ts',
      'auth/login/route.ts',
      'auth/logout-all/route.ts',
      'auth/logout/route.ts',
      'auth/register/route.ts',
      'auth/sessions/route.ts',
      'data/route.ts',
      'entries/[id]/route.ts',
      'entries/bounds/route.ts',
      'entries/route.ts',
      'healthz/route.ts',
      'me/route.ts',
      'push/subscribe/route.ts',
      'push/test/route.ts',
      'reminder/route.ts',
      'vault/route.ts',
    ]);
  });

  it('rute data hanya mengambil identitas dari sesi (handler tidak membaca userId dari body/query)', () => {
    const text = readFileSync(path.join(root, 'src/lib/api/data-handlers.ts'), 'utf8');
    expect(text).not.toMatch(/body\??\.(userId|user_id|userCode)/);
    expect(text).not.toMatch(/searchParams\.get\(["'](userId|user_id|userCode)/);
  });

  it("pemindaian token desain bersih (warna dan ukuran hanya lewat token)", () => {
    const r = spawnSync(process.execPath, ["scripts/check-tokens.mjs"], { cwd: root, encoding: "utf8" });
    expect(r.stderr + r.stdout).toMatch(/bersih/);
    expect(r.status).toBe(0);
  });
});
