import { existsSync, readFileSync } from "node:fs";
import { localParts } from "../src/lib/domain/reminders";
import { MAX_IMAGE_BYTES } from "../src/lib/domain/scan";
import { imageType } from "../src/lib/server/scan/image";
import type { Image } from "../src/lib/server/scan/reader";
import { Scanner } from "../src/lib/server/scan/service";
import { scanSettings } from "../src/lib/server/scan/settings";

type Parts = { http?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void> };

const table = (rows: string[][]) => {
  const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((c, i) => c.padEnd(wide[i])).join("  ").trimEnd());
};

/** Asks every model once, whatever the others did, so that the owner can order SCAN_CHAIN by facts. */
async function compare(scanner: Scanner, image: Image, today: string, print: (line: string) => void, sleep: (ms: number) => Promise<void>): Promise<number> {
  const rows = [["penyedia", "model", "hasil", "status", "durasi", "json", "total", "tanggal"]];
  let read = 0;
  for (const link of scanner.settings.chain) {
    if (!scanner.models.usable(link)) {
      rows.push([link.provider, link.model, "tidak bisa dipakai (lihat peringatan)", "-", "-", "-", "-", "-"]);
      continue;
    }
    const wait = scanner.rests.freeWait(link);
    if (wait > 0) {
      print(`Menunggu ${Math.ceil(wait / 1000)} dtk (batas model gratis kenari)...`);
      await sleep(wait);
    }
    const { result, answer, reply, ms } = await scanner.attempt(link, image, today);
    const value = answer?.kind === "read" ? answer.value : null;
    if (value) read++;
    rows.push([link.provider, link.model, result, String(reply.facts?.http ?? "-"), `${(ms / 1000).toFixed(1)} dtk`, answer && answer.kind !== "garbled" ? "ya" : "tidak", value ? String(value.total) : "-", value?.tanggal ?? "-"]);
  }
  print("");
  for (const line of table(rows)) print(line);
  return read > 0 ? 0 : 1;
}

/**
 * For the owner: reads one receipt photo with the local environment, through the same code as the server.
 * Prints the log lines and the checked result, or with `--each` a table of all models. Never a key or a raw answer.
 */
export async function tryScan(args: string[], env: Record<string, string | undefined>, print: (line: string) => void, parts: Parts = {}): Promise<number> {
  const each = args.includes("--each");
  const file = args.find((a) => !a.startsWith("--"));
  const problems: string[] = [];
  const settings = scanSettings({ ...env, SCAN_ENABLED: "1" }, (why) => problems.push(why));
  for (const p of problems) print(`Periksa pengaturan: ${p}`);
  if (!settings) {
    print("Belum bisa mencoba. Isi SCAN_CHAIN dan kunci penyedianya (OPENCODE_API_KEY dan/atau KENARI_API_KEY) di .env lokal.");
    return 1;
  }
  if (!file || !existsSync(file)) {
    print("Pakai: npm run scan:try -- [--each] <berkas gambar>");
    return 1;
  }
  const bytes = new Uint8Array(readFileSync(file));
  const mime = imageType(bytes);
  if (!mime || bytes.length > MAX_IMAGE_BYTES) {
    print(mime ? "Gambarnya lebih dari 1,5 MB. Perkecil dulu (aplikasi melakukannya sendiri di perangkat)." : "Berkasnya bukan JPEG, PNG, atau WebP.");
    return 1;
  }
  const scanner = new Scanner(settings, { log: print, http: parts.http, now: parts.now });
  await scanner.models.refresh();
  const today = localParts(new Date(), "Asia/Jakarta").date;
  if (each) return compare(scanner, { bytes, mime }, today, print, parts.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))));
  const out = await scanner.read({ bytes, mime }, today);
  print(out.kind === "read" ? JSON.stringify(out.value, null, 2) : out.kind === "unreadable" ? "Struk tidak terbaca (tidak ada total)." : "Semua percobaan gagal.");
  return out.kind === "read" ? 0 : 1;
}

if (process.argv[1]?.endsWith("scan-try.ts")) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  void tryScan(process.argv.slice(2), process.env, console.log).then((code) => (process.exitCode = code));
}
