// Menyiapkan basis data uji sekali pakai (roles, migrasi dari kosong), lalu menjalankan Playwright
// terhadap `next start`. Butuh: build sudah ada (npm run build) dan TEST_ADMIN_DATABASE_URL.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { createRequire } from "node:module";
import pg from "pg";

const webpush = createRequire(import.meta.url)("web-push");

const adminUrl = process.env.TEST_ADMIN_DATABASE_URL;
if (!adminUrl) {
  console.error("TEST_ADMIN_DATABASE_URL belum diatur");
  process.exit(2);
}
const APP_PW = "app_e2e_pw";
const MIG_PW = "mig_e2e_pw";
const db = `dc_e2e_${randomBytes(4).toString("hex")}`;
const withCreds = (user, pw) => {
  const u = new URL(adminUrl);
  u.username = user;
  u.password = pw;
  u.pathname = `/${db}`;
  return u.toString();
};

const admin = new pg.Client({ connectionString: adminUrl });
await admin.connect();
for (const [name, pw] of [["dailycash_app", APP_PW], ["dailycash_migrate", MIG_PW]]) {
  const attrs = "LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS";
  const ex = await admin.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [name]);
  await admin.query(`${ex.rowCount ? "ALTER" : "CREATE"} ROLE ${name} ${attrs} PASSWORD '${pw}'`);
}
await admin.query(`CREATE DATABASE ${db} OWNER dailycash_migrate`);
await admin.query(`GRANT CONNECT ON DATABASE ${db} TO dailycash_app`);

let code = 1;
try {
  const migrateUrl = withCreds("dailycash_migrate", MIG_PW);
  const mig = spawnSync(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], {
    env: { ...process.env, MIGRATE_DATABASE_URL: migrateUrl },
    stdio: "inherit",
  });
  if (mig.status !== 0) throw new Error("migrasi gagal");
  // Kunci VAPID sekali pakai (sintetis) dan mode uji push: tidak menghubungi layanan push mana pun.
  const vapid = webpush.generateVAPIDKeys();
  const r = spawnSync(process.execPath, [path.resolve("node_modules/@playwright/test/cli.js"), "test", ...process.argv.slice(2)], {
    env: {
      ...process.env,
      DATABASE_URL: withCreds("dailycash_app", APP_PW),
      E2E_MIGRATE_URL: migrateUrl,
      APP_ORIGIN: "http://localhost:3100",
      AUTH_MIN_RESPONSE_MS: "100",
      NODE_ENV: "production",
      PUSH_FAKE: "1",
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: "mailto:uji@example.test",
    },
    stdio: "inherit",
  });
  code = r.status ?? 1;
} finally {
  await admin.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`).catch(() => {});
  await admin.end();
}
process.exit(code);
