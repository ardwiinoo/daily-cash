import { PrismaClient } from "./src/generated/prisma/client/index.js";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function clear() {
  console.log("Deleting all transactions to fix foreign key constraint...");
  await prisma.transaction.deleteMany();
  console.log("Done!");
  process.exit(0);
}
clear();
