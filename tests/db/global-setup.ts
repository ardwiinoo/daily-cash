import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import pg from "pg";

// Hanya data sintetis. Kata sandi di bawah hanya untuk role uji sekali pakai
// di Postgres lokal/CI; bukan rahasia.
const APP_PW = "app_test_pw";
const MIG_PW = "mig_test_pw";

function withCreds(base: string, user: string, pw: string, db: string) {
  const u = new URL(base);
  u.username = user;
  u.password = pw;
  u.pathname = `/${db}`;
  return u.toString();
}

export default async function setup() {
  const adminUrl = process.env.TEST_ADMIN_DATABASE_URL;
  if (!adminUrl) {
    throw new Error(
      "TEST_ADMIN_DATABASE_URL belum diatur (superuser Postgres sekali pakai untuk tes). " +
        "Contoh: jalankan Postgres lokal lalu atur variabel itu di shell.",
    );
  }
  const dbName = `dc_test_${randomBytes(4).toString("hex")}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();

  // Role bersifat cluster-wide; buat bila belum ada, selalu reset atribut.
  for (const [name, pw] of [
    ["dailycash_app", APP_PW],
    ["dailycash_migrate", MIG_PW],
  ] as const) {
    const exists = await admin.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [name]);
    const attrs = "LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS";
    if (exists.rowCount) await admin.query(`ALTER ROLE ${name} ${attrs} PASSWORD '${pw}'`);
    else await admin.query(`CREATE ROLE ${name} ${attrs} PASSWORD '${pw}'`);
  }
  await admin.query(`CREATE DATABASE ${dbName} OWNER dailycash_migrate`);
  await admin.query(`REVOKE CONNECT ON DATABASE ${dbName} FROM PUBLIC`);
  await admin.query(`GRANT CONNECT ON DATABASE ${dbName} TO dailycash_app`);

  const migrateUrl = withCreds(adminUrl, "dailycash_migrate", MIG_PW, dbName);
  const appUrl = withCreds(adminUrl, "dailycash_app", APP_PW, dbName);

  const prismaBin = path.resolve("node_modules/prisma/build/index.js");
  const res = spawnSync(process.execPath, [prismaBin, "migrate", "deploy"], {
    env: { ...process.env, MIGRATE_DATABASE_URL: migrateUrl, DATABASE_URL: "" },
    encoding: "utf8",
  });
  if (res.status !== 0) {
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await admin.end();
    throw new Error(`prisma migrate deploy gagal:\n${res.stdout}\n${res.stderr}`);
  }

  process.env.TEST_MIGRATE_URL = migrateUrl;
  process.env.TEST_APP_URL = appUrl;
  process.env.TEST_DB_NAME = dbName;

  return async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await admin.end();
  };
}
