import { REMINDER_BODY, REMINDER_LINK, REMINDER_TITLE, allowedEndpoint } from "@/lib/domain/reminders";

export type Vapid = { publicKey: string; privateKey: string; subject: string };
export type Target = { endpoint: string; p256dh: string; auth: string };
/** Status 0 means the request never got an answer. Nothing here ever carries a payload or an endpoint into a log. */
export type Sender = (to: Target, payload: string) => Promise<{ status: number }>;

/** Reads the three variables; any missing or malformed one switches reminders off. Only the public key ever leaves the server. */
export function vapidFromEnv(env: Record<string, string | undefined> = process.env): Vapid | null {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (!/^[A-Za-z0-9_-]{87}$/.test(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey)) return null;
  if (!/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

/** The payload is fixed text plus the app link. No user data. */
export const reminderPayload = (): string => JSON.stringify({ title: REMINDER_TITLE, body: REMINDER_BODY, url: REMINDER_LINK });

/** The real sender (web-push, loaded on first use). The endpoint is checked again right before sending. */
export function realSender(vapid: Vapid): Sender {
  return async (to, payload) => {
    if (!allowedEndpoint(to.endpoint)) return { status: 400 };
    try {
      const { default: webpush } = await import("web-push");
      const r = await webpush.sendNotification({ endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } }, payload, {
        vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
        TTL: 3600,
        timeout: 10_000,
      });
      return { status: r.statusCode };
    } catch (e) {
      const code = (e as { statusCode?: unknown }).statusCode;
      return { status: typeof code === "number" ? code : 0 };
    }
  };
}
