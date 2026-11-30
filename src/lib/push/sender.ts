import * as webpushNs from "web-push";

// web-push 4.x hanya ESM dengan ekspor bernama dan TANPA default export: `import webpush from` bernilai
// undefined di build produksi. Namespace + interop menutup kedua bentuk (ESM bernama atau CJS default).
const webpush = ((webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs) as typeof webpushNs;

// Pengirim Web Push (VAPID) lewat pustaka `web-push` (teraudit; tidak ada kripto buatan sendiri).
// Kunci VAPID hanya dibaca dari lingkungan (.env), tidak pernah ditulis ke kode atau log.

export type PushSub = { endpoint: string; p256dh: string; auth: string };
export type SendResult = { status: number };
export type Sender = (sub: PushSub, payload: string) => Promise<SendResult>;

/** Mode uji: tidak menghubungi layanan push mana pun (dipakai Playwright). Jangan diaktifkan di produksi. */
export const pushFake = () => process.env.PUSH_FAKE === "1";

export function vapidConfigured(): boolean {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

export const pushAvailable = () => vapidConfigured() || pushFake();

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY || (pushFake() ? "fake" : null);
}

let configured = false;
function realSender(): Sender {
  if (!configured) {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
    configured = true;
  }
  return async (sub, payload) => {
    try {
      const r = await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
        TTL: 1800, // pengingat basi (>30 menit) tidak berguna: layanan push boleh membuangnya
        urgency: "normal",
        timeout: 10_000,
      });
      return { status: r.statusCode };
    } catch (e) {
      // web-push melempar untuk status non-2xx dengan statusCode; galat jaringan = 0
      return { status: (e as { statusCode?: number }).statusCode ?? 0 };
    }
  };
}

function fakeSender(): Sender {
  return async () => ({ status: 201 });
}

export function getSender(): Sender {
  return pushFake() ? fakeSender() : realSender();
}

/**
 * Hanya layanan push resmi yang boleh menjadi tujuan (mencegah SSRF: pengguna tidak boleh menyuruh server
 * mengirim POST ke alamat sembarang). Wajib https, tanpa kredensial, port 443.
 */
const ALLOWED_HOST_SUFFIXES = [".googleapis.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];
const ALLOWED_HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"];

export function isAllowedPushEndpoint(raw: string): boolean {
  if (typeof raw !== "string" || raw.length > 1024) return false;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  if (pushFake()) return true; // tidak pernah dihubungi
  const h = u.hostname.toLowerCase();
  return ALLOWED_HOSTS.includes(h) || ALLOWED_HOST_SUFFIXES.some((s) => h.endsWith(s) && h.length > s.length);
}
