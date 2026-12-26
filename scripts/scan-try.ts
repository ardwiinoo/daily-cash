import { existsSync, readFileSync } from "node:fs";
import { localParts } from "../src/lib/domain/reminders";
import { MAX_IMAGE_BYTES } from "../src/lib/domain/scan";
import { imageType } from "../src/lib/server/scan/image";
import { Scanner } from "../src/lib/server/scan/service";
import { scanSettings } from "../src/lib/server/scan/settings";

/**
 * For the owner: reads one receipt photo with the local environment, through the same code as the server.
 * Prints the attempts (provider, model, outcome, time) and the checked result. Never a key or a raw answer.
 */
export async function tryScan(file: string | undefined, env: Record<string, string | undefined>, print: (line: string) => void, http?: typeof fetch): Promise<number> {
  const problems: string[] = [];
  const settings = scanSettings({ ...env, SCAN_ENABLED: "1" }, (why) => problems.push(why));
  for (const p of problems) print(`Periksa pengaturan: ${p}`);
  if (!settings) {
    print("Belum bisa mencoba. Isi SCAN_CHAIN dan kunci penyedianya (OPENCODE_API_KEY dan/atau KENARI_API_KEY) di .env lokal.");
    return 1;
  }
  if (!file || !existsSync(file)) {
    print("Pakai: npm run scan:try -- <berkas gambar>");
    return 1;
  }
  const bytes = new Uint8Array(readFileSync(file));
  const mime = imageType(bytes);
  if (!mime || bytes.length > MAX_IMAGE_BYTES) {
    print(mime ? "Gambarnya lebih dari 1,5 MB. Perkecil dulu (aplikasi melakukannya sendiri di perangkat)." : "Berkasnya bukan JPEG, PNG, atau WebP.");
    return 1;
  }
  const scanner = new Scanner(settings, { log: print, http });
  await scanner.models.refresh();
  const out = await scanner.read({ bytes, mime }, localParts(new Date(), "Asia/Jakarta").date);
  print(out.kind === "read" ? JSON.stringify(out.value, null, 2) : out.kind === "unreadable" ? "Struk tidak terbaca (tidak ada total)." : "Semua percobaan gagal.");
  return out.kind === "read" ? 0 : 1;
}

if (process.argv[1]?.endsWith("scan-try.ts")) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  void tryScan(process.argv[2], process.env, console.log).then((code) => (process.exitCode = code));
}
