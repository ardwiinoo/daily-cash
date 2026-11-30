import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as { __prisma?: PrismaClient };

/**
 * Klien Prisma untuk ROLE APLIKASI (DATABASE_URL): bukan pemilik tabel,
 * tanpa BYPASSRLS. Dibuat malas (lazy) supaya `next build` tidak butuh DB.
 */
export function getPrisma(): PrismaClient {
  if (!globalForPrisma.__prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL belum diatur");
    globalForPrisma.__prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString, max: 5 }),
    });
  }
  return globalForPrisma.__prisma;
}
