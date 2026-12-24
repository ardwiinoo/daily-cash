import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { adminUrl, APP, connString, OWNER } from "../db/env";

export const E2E_DB = "kas_e2e";
export const e2eAppUrl = () => connString(APP.user, APP.password, E2E_DB);
export const e2eAdminUrl = () => adminUrl(E2E_DB);

/** Fresh database with the real migrations and the two roles, like production's newdb.sh. */
export default async function setup() {
  const admin = new Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    for (const r of [OWNER, APP]) {
      const exists = await admin.query("select 1 from pg_roles where rolname = $1", [r.user]);
      const pw = r.password.replace(/'/g, "''");
      const verb = exists.rowCount ? "alter" : "create";
      await admin.query(`${verb} role "${r.user}" login nosuperuser nobypassrls password '${pw}'`);
    }
    await admin.query(`drop database if exists ${E2E_DB} with (force)`);
    await admin.query(`create database ${E2E_DB} owner "${OWNER.user}"`);
  } finally {
    await admin.end();
  }
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, MIGRATE_DATABASE_URL: connString(OWNER.user, OWNER.password, E2E_DB) },
    stdio: "pipe",
  });
}
