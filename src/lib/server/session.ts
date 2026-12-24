import { createHash, randomBytes } from "node:crypto";

export const COOKIE_NAME = "__Host-session";
export const IDLE_MS = 30 * 24 * 3600 * 1000;
export const RENEW_AFTER_MS = 24 * 3600 * 1000;
export const ABSOLUTE_MS = 180 * 24 * 3600 * 1000;
export const IDLE_SECONDS = IDLE_MS / 1000;

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function newToken(): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): Buffer {
  return createHash("sha256").update(token).digest();
}

export function readToken(req: Request): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === COOKIE_NAME) {
      const v = part.slice(i + 1).trim();
      return TOKEN_RE.test(v) ? v : null;
    }
  }
  return null;
}

export function sessionCookie(token: string): string {
  return `${COOKIE_NAME}=${token}; Max-Age=${IDLE_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export function clearCookie(): string {
  return `${COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export type SessionRow = { createdAt: Date; lastUsedAt: Date };
export type SessionDecision = "expired" | "renew" | "keep";

/** Idle expiry is enforced in the database (find_session). This adds the absolute cap and renewal. */
export function decide(row: SessionRow, now: Date): SessionDecision {
  if (now.getTime() - row.createdAt.getTime() > ABSOLUTE_MS) return "expired";
  if (now.getTime() - row.lastUsedAt.getTime() >= RENEW_AFTER_MS) return "renew";
  return "keep";
}

export function cleanDeviceLabel(raw: unknown): string {
  const text = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
  if (!text) return "Perangkat";
  return [...text].slice(0, 40).join("");
}
