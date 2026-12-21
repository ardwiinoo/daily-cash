import { defineConfig } from "prisma/config";

// Migrations run as the owner role and read ONLY MIGRATE_DATABASE_URL (no fallback to the app role).
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.MIGRATE_DATABASE_URL ?? "" },
});
