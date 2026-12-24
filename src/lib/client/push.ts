import { api } from "./api";

export type Support = "ok" | "unsupported";

export const pushSupported = (): boolean => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** applicationServerKey wants bytes; the server sends the public key as base64url. */
export function keyToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64url.length % 4)) % 4);
  const bin = atob((b64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export const toB64url = (buf: ArrayBuffer | null): string => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "");

/** Same fingerprint as the server (SHA-256 of the endpoint), so the card can tell which device in the list is this one. */
export async function endpointKey(endpoint: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A short, readable label such as "Android · Chrome". */
export function deviceLabel(ua: string): string {
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iPod/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Perangkat";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Peramban";
  return `${os} · ${br}`;
}

export type EnableResult = "ok" | "denied" | "unsupported" | "failed" | "network";

/** Asks for permission (call this from a tap), registers the worker, subscribes, and tells the server. */
export async function enableDevice(publicKey: string): Promise<EnableResult> {
  if (!pushSupported()) return "unsupported";
  const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (perm !== "granted") return "denied";
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
    const json = sub.toJSON();
    const r = await api("POST", "/api/push", { endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? toB64url(sub.getKey("p256dh")), auth: json.keys?.auth ?? toB64url(sub.getKey("auth")), device_label: deviceLabel(navigator.userAgent) });
    if (!r.ok) {
      if (r.status === 0) return "network";
      return "failed";
    }
    return "ok";
  } catch {
    return "failed";
  }
}

/** Turns this device off in the browser and on the server. */
export async function disableDevice(): Promise<boolean> {
  if (!pushSupported()) return true;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return true;
  const endpoint = sub.endpoint;
  const r = await api("DELETE", "/api/push", { endpoint });
  if (!r.ok) return false;
  await sub.unsubscribe().catch(() => false);
  return true;
}

/** The fingerprint of this browser's current subscription, or null. Never registers a worker. */
export async function thisDeviceKey(): Promise<string | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub ? endpointKey(sub.endpoint) : null;
}
