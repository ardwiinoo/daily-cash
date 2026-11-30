import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "./client";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Jalankan kueri sebagai satu pengguna: membuka transaksi lalu
 * `set_config('app.user_id', <id>, true)` (berlaku hanya di transaksi ini),
 * sehingga RLS di basis data membatasi semua baris ke pengguna itu.
 *
 * `userId` HARUS berasal dari sesi di server (cookie), tidak pernah dari klien.
 */
export async function withUser<T>(
  userId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = getPrisma(),
): Promise<T> {
  if (!UUID_RE.test(userId)) throw new Error("userId tidak valid");
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    return fn(tx);
  });
}
