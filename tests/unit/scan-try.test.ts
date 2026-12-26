// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { tryScan } from "../../scripts/scan-try";

const dir = mkdtempSync(join(tmpdir(), "struk-"));
const photo = join(dir, "struk.jpg");
writeFileSync(photo, Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]));
afterAll(() => rmSync(dir, { recursive: true }));

const KEY = "kunci-penyedia-uji";
const env = { SCAN_CHAIN: "opencode=rusak,opencode=uji", OPENCODE_API_KEY: KEY };
const http = (async (url: string, init: RequestInit) => {
  if (!init.body) throw new Error("no list");
  if (String(init.body).includes('"rusak"')) return Response.json({ error: { message: `rahasia ${KEY}` } }, { status: 500 });
  return Response.json({ choices: [{ message: { content: '{"total":"Rp 45.000","tanggal":"2026-12-25","toko":"Toko Uji","keyakinan":"tinggi","catatan":"MENTAH"}' }, finish_reason: "stop" }] });
}) as unknown as typeof fetch;

describe("Owner trial script", () => {
  it("Trial: prints the attempts and the checked result, but no key and no raw answer", async () => {
    const out: string[] = [];
    expect(await tryScan(photo, env, (l) => out.push(l), http)).toBe(0);
    const text = out.join("\n");
    expect(text).toContain('"total": 45000');
    expect(text).toContain('"model":"rusak","result":"server"');
    expect(text).toContain('"model":"uji","result":"read"');
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("MENTAH");
  });

  it("Missing settings: names the variables and fails", async () => {
    const out: string[] = [];
    expect(await tryScan(photo, {}, (l) => out.push(l), http)).toBe(1);
    expect(out.join()).toMatch(/SCAN_CHAIN.*OPENCODE_API_KEY.*KENARI_API_KEY/);
    expect(await tryScan(undefined, env, (l) => out.push(l), http)).toBe(1);
  });
});
