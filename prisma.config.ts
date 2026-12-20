import { defineConfig } from "prisma/config";

// Migrations run as a separate owner role (MIGRATE_DATABASE_URL); the app uses DATABASE_URL.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? "" },
});
