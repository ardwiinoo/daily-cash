import { getPrisma } from "@/lib/db";
import { COOKIE_NAME, getCookie } from "@/lib/api/http";
import { hashToken, newToken } from "./tokens";

// Sesi (PRD 6.2): token acak 256 bit, hanya SHA-256-nya disimpan. Berlaku 30 hari
// berjalan (diperpanjang saat dipakai), batas mutlak 90 hari. Pencarian sesi
// lewat fungsi SECURITY DEFINER sempit session_lookup().

export const SLIDING_MS = 30 * 24 * 3600_000;
export const ABSOLUTE_MS = 90 * 24 * 3600_000;
const TOUCH_EVERY_MS = 3600_000; // tulis ulang masa berlaku paling sering tiap jam

export type SessionInfo = { sessionId: string; userId: string };

export async function createSession(userId: string, label: string): Promise<{ token: string; maxAgeSec: number }> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SLIDING_MS);
  await getPrisma().session.create({
    data: { userId, tokenHash: Uint8Array.from(hashToken(token)), expiresAt, deviceLabel: label },
    select: { id: true }, // jangan RETURNING token_hash (hak SELECT tidak ada)
  });
  return { token, maxAgeSec: Math.floor(SLIDING_MS / 1000) };
}

type LookupRow = { session_id: string; user_id: string; created_at: Date; expires_at: Date };

/** Identitas HANYA dari cookie. Mengembalikan null bila tidak ada, kedaluwarsa, dicabut, atau melewati 90 hari. */
export async function sessionFromRequest(req: Request): Promise<SessionInfo | null> {
  const token = getCookie(req, COOKIE_NAME);
  if (!token || token.length > 128) return null;
  const prisma = getPrisma();
  const rows = await prisma.$queryRaw<LookupRow[]>`SELECT * FROM session_lookup(${hashToken(token)})`;
  const row = rows[0];
  if (!row) return null;
  const now = Date.now();
  const createdAt = new Date(row.created_at).getTime();
  if (now - createdAt >= ABSOLUTE_MS) {
    await prisma.session.deleteMany({ where: { id: row.session_id } });
    return null;
  }
  const expiresAt = new Date(row.expires_at).getTime();
  const next = Math.min(now + SLIDING_MS, createdAt + ABSOLUTE_MS);
  if (next - expiresAt > TOUCH_EVERY_MS) {
    await prisma.session.update({
      where: { id: row.session_id },
      data: { lastUsedAt: new Date(now), expiresAt: new Date(next) },
      select: { id: true },
    });
  }
  return { sessionId: row.session_id, userId: row.user_id };
}

export async function revokeSession(sessionId: string): Promise<void> {
  await getPrisma().session.deleteMany({ where: { id: sessionId } });
}

export async function revokeAllSessions(userId: string): Promise<number> {
  return (await getPrisma().session.deleteMany({ where: { userId } })).count;
}

export async function listSessions(userId: string) {
  return getPrisma().session.findMany({
    where: { userId },
    select: { id: true, deviceLabel: true, createdAt: true, lastUsedAt: true },
    orderBy: { lastUsedAt: "desc" },
  });
}
