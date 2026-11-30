import "dotenv/config";
import { defineConfig } from "prisma/config";

// CLI (migrate, generate) memakai role MIGRASI (pemilik tabel).
// Aplikasi saat berjalan memakai DATABASE_URL (role terbatas) lewat src/lib/db.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["MIGRATE_DATABASE_URL"] ?? process.env["DATABASE_URL"],
  },
});
