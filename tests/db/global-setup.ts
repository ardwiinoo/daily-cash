import { execFileSync } from "node:child_process";
import { Client } from "pg";
import { adminUrl, APP, OWNER, ownerUrl, TEST_DB } from "./env";

// Mirrors what newdb.sh does in production: a non-superuser owner for migrations and a
// separate application role without BYPASSRLS. Then applies the real migrations.
export default async function setup() {
  const admin = new Client({ connectionString: adminUrl() });
  await admin.connect();
  try {
    for (const r of [OWNER, APP]) {
      const exists = await admin.query("select 1 from pg_roles where rolname = $1", [r.user]);
      const ident = `"${r.user}"`;
      const pw = r.password.replace(/'/g, "''");
      if (exists.rowCount) await admin.query(`alter role ${ident} login nosuperuser nobypassrls password '${pw}'`);
      else await admin.query(`create role ${ident} login nosuperuser nobypassrls password '${pw}'`);
    }
    await admin.query(`drop database if exists ${TEST_DB} with (force)`);
    await admin.query(`create database ${TEST_DB} owner "${OWNER.user}"`);
  } finally {
    await admin.end();
  }
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
      env: { ...process.env, MIGRATE_DATABASE_URL: ownerUrl() },
      stdio: "pipe",
    });
  } catch (e) {
    const err = e as { stdout?: Buffer; stderr?: Buffer };
    throw new Error(`prisma migrate deploy failed:\n${err.stderr?.toString() ?? ""}`.slice(0, 2000));
  }
}
