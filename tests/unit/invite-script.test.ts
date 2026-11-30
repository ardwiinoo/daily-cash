import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashToken } from "@/lib/auth/tokens";

const root = path.resolve(__dirname, "../..");
const sh = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;

// Variabel dilewatkan di dalam perintah (bukan lewat env proses) agar jalan juga
// dengan bash di Windows/WSL yang tidak meneruskan env.
const run = (env: Record<string, string> = {}) => {
  const vars = { APP_ORIGIN: "https://kas.contoh.test/", KAS_BASE: "/tidak/ada", ...env };
  const prefix = Object.entries(vars).map(([k, v]) => `${k}=${sh(v)}`).join(" ");
  return spawnSync("bash", ["-c", `${prefix} bash scripts/invite.sh --dry-run`], { cwd: root, encoding: "utf8" });
};

describe("scripts/invite.sh", () => {
  it("mencetak tautan /daftar?i=<token> dan SQL dengan hash yang sama dengan hashToken() aplikasi", () => {
    const r = run();
    expect(r.status, r.stderr).toBe(0);
    const link = /(https:\/\/\S+)/.exec(r.stdout)![1];
    const m = /^https:\/\/kas\.contoh\.test\/daftar\?i=([A-Za-z0-9_-]{43})$/.exec(link);
    expect(m, link).not.toBeNull();
    const token = m![1];
    const sql = /SQL: (.*)/.exec(r.stdout)![1];
    expect(sql).toContain(`decode('${hashToken(token).toString("hex")}','hex')`);
    expect(sql).toContain("interval '7 days'");
    expect(sql).not.toContain(token); // token polos tidak masuk SQL/basis data
  });

  it("token berbeda tiap pemanggilan", () => {
    const a = /i=(\S+)/.exec(run().stdout)![1];
    const b = /i=(\S+)/.exec(run().stdout)![1];
    expect(a).not.toBe(b);
  });

  it("menolak masa berlaku bukan angka (mencegah injeksi SQL)", () => {
    const r = run({ INVITE_DAYS: "7'; DROP TABLE users;--" });
    expect(r.status).not.toBe(0);
  });
});
