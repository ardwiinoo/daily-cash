import { getPrisma } from "@/lib/db";

// Selalu dinamis: memeriksa DB saat dipanggil, bukan saat build.
export const dynamic = "force-dynamic";

/** 200 bila basis data terjangkau. Tanpa data; tanpa detail galat. */
export async function GET() {
  try {
    await getPrisma().$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "db_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
