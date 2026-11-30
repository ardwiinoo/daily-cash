// Pembantu HTTP untuk rute API. Murni Request/Response (tanpa next/headers),
// supaya bisa diuji langsung dengan Postgres sungguhan tanpa menjalankan Next.

export const COOKIE_NAME = "__Host-session";

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

export const errors = {
  badRequest: () => json({ error: "Permintaan tidak valid" }, 400),
  unauthorized: () => json({ error: "Tidak diizinkan" }, 401),
  forbidden: () => json({ error: "Dilarang" }, 403),
  notFound: () => json({ error: "Tidak ditemukan" }, 404),
  conflict: () => json({ error: "Konflik" }, 409),
  tooLarge: () => json({ error: "Terlalu besar" }, 413),
  server: () => json({ error: "Terjadi kesalahan" }, 500),
};

export function getCookie(req: Request, name: string): string | null {
  const h = req.headers.get("cookie");
  if (!h) return null;
  for (const part of h.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export function sessionCookie(token: string, maxAgeSec: number): string {
  return `${COOKIE_NAME}=${token}; Max-Age=${maxAgeSec}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export function clearSessionCookie(): string {
  return `${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

/**
 * Alamat klien. Di belakang Caddy, X-Forwarded-For berisi alamat klien yang
 * DITAMBAHKAN Caddy di ujung kanan; entri di kiri bisa dipalsukan klien, jadi
 * dipakai entri terakhir. Aplikasi hanya terikat ke 127.0.0.1, jadi header ini
 * hanya berasal dari Caddy.
 */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (!xff) return "unknown";
  const last = xff.split(",").pop()?.trim();
  return last || "unknown";
}

/** Perlindungan CSRF: semua metode pengubah data wajib membawa Origin yang sama dengan APP_ORIGIN. */
export function originOk(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const expected = process.env.APP_ORIGIN || new URL(req.url).origin;
  try {
    return new URL(origin).origin === new URL(expected).origin;
  } catch {
    return false;
  }
}

/** Ringkasan user-agent untuk label perangkat. Tanpa IP. */
export function deviceLabel(ua: string | null): string {
  if (!ua) return "Perangkat tidak dikenal";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Peramban";
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "OS lain";
  return `${browser} di ${os}`;
}

/** Log satu baris per kejadian. JANGAN pernah menyertakan frasa, rahasia, token, atau isi data. */
export function logEvent(event: string, fields: Record<string, string | number | boolean> = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), event, ...fields }));
}

export async function readJson(req: Request, maxBytes = 16384): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
