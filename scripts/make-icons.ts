import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

// Draws the app icons (a cream coin ring on the brand purple) with plain math and writes PNGs.
// No dependency: only run this to regenerate public/icons/. Artwork can be replaced by dropping PNGs of the same names.
const PURPLE = [0x4c, 0x41, 0x7f]; // token-ok: same value as --color-primary
const CREAM = [0xfb, 0xf8, 0xf3]; // token-ok: same value as --color-bg

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** size: pixels. rounded: corner radius as a fraction of the size (0 = full bleed). mark: scale of the coin (1 = normal). */
export function drawIcon(size: number, rounded: number, mark: number): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const S = 3; // supersampling per axis
  const r = size * rounded;
  const cx = size / 2;
  const R1 = size * 0.3 * mark;
  const R2 = size * 0.2 * mark;
  const R3 = size * 0.09 * mark;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let cov = 0;
      let cream = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const px = x + (sx + 0.5) / S;
          const py = y + (sy + 0.5) / S;
          const dx = Math.max(Math.abs(px - cx) - (cx - r), 0);
          const dy = Math.max(Math.abs(py - cx) - (cx - r), 0);
          if (dx * dx + dy * dy > r * r && r > 0) continue; // outside the rounded square
          cov++;
          const d = Math.hypot(px - cx, py - cx);
          if ((d <= R1 && d >= R2) || d <= R3) cream++;
        }
      const total = S * S;
      const i = y * (size * 4 + 1) + 1 + x * 4;
      const a = cov / total;
      const t = cov ? cream / cov : 0;
      for (let c = 0; c < 3; c++) raw[i + c] = Math.round(PURPLE[c] * (1 - t) + CREAM[c] * t);
      raw[i + 3] = Math.round(a * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

if (process.argv[1]?.endsWith("make-icons.ts")) {
  mkdirSync("public/icons", { recursive: true });
  writeFileSync("public/icons/icon-192.png", drawIcon(192, 0.22, 1));
  writeFileSync("public/icons/icon-512.png", drawIcon(512, 0.22, 1));
  writeFileSync("public/icons/maskable-512.png", drawIcon(512, 0, 0.8)); // full bleed, mark inside the safe zone
  writeFileSync("public/icons/apple-touch-icon.png", drawIcon(180, 0, 1)); // iOS rounds the corners itself
  console.log("icons written to public/icons/");
}
