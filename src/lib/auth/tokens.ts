import { createHash, randomBytes } from "node:crypto";
import { toB64u } from "@/lib/crypto/encoding";

/** Token acak 256 bit (sesi dan undangan), base64url. */
export function newToken(): string {
  return toB64u(randomBytes(32));
}

/** SHA-256 dari token (string apa adanya, UTF-8). Hanya hash ini yang disimpan. */
export function hashToken(token: string): Buffer {
  return createHash("sha256").update(token, "utf8").digest();
}
