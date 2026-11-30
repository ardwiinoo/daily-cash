import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import type pg from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { withUser } from "@/lib/db/with-user";
import { ownerPool, seedEntry, seedUser } from "./helpers";

let prisma: PrismaClient;
let owner: pg.Pool;
let a: string;
let b: string;

beforeAll(async () => {
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.TEST_APP_URL }) });
  owner = ownerPool();
  a = await seedUser(owner);
  b = await seedUser(owner);
  await seedEntry(owner, a, "2026-11-10");
  await seedEntry(owner, b, "2026-11-10");
});
afterAll(async () => {
  await prisma.$disconnect();
  await owner.end();
});

describe("withUser (Prisma, role aplikasi)", () => {
  it("hanya melihat baris pengguna itu", async () => {
    const rows = await withUser(a, (tx) => tx.entry.findMany(), prisma);
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(a);
  });

  it("tanpa withUser, kueri Prisma mengembalikan nol baris", async () => {
    expect(await prisma.entry.findMany()).toHaveLength(0);
  });

  it("tidak bocor antar transaksi pada koneksi yang dipakai ulang", async () => {
    for (let i = 0; i < 6; i++) {
      const rowsA = await withUser(a, (tx) => tx.entry.findMany(), prisma);
      const rowsB = await withUser(b, (tx) => tx.entry.findMany(), prisma);
      expect(rowsA.map((r) => r.userId)).toEqual([a]);
      expect(rowsB.map((r) => r.userId)).toEqual([b]);
      expect(await prisma.entry.count()).toBe(0);
    }
  });

  it("tidak bisa menghapus baris pengguna lain walau id diketahui", async () => {
    const victim = await owner.query("SELECT id FROM entries WHERE user_id=$1", [b]);
    const r = await withUser(a, (tx) => tx.entry.deleteMany({ where: { id: victim.rows[0].id } }), prisma);
    expect(r.count).toBe(0);
  });

  it("menolak userId yang bukan UUID", async () => {
    await expect(withUser("1; DROP TABLE entries", async () => 1, prisma)).rejects.toThrow(/tidak valid/);
  });
});
