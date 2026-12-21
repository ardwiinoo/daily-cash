import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, connString, OWNER } from "./env";
import { connect } from "./helpers";

const DB = "kas_migrate_cmd";
const dirs: string[] = [];
let admin: Client;

/** Run the exact command the migrate image runs, with the migration env file as its only secret source. */
function runMigrate(url: string) {
  const dir = mkdtempSync(join(tmpdir(), "migrate-"));
  dirs.push(dir);
  const file = join(dir, "migrate.env");
  writeFileSync(file, `MIGRATE_DATABASE_URL=${url}\n`);
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.MIGRATE_DATABASE_URL;
  const r = spawnSync(process.execPath, [`--env-file=${file}`, "node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env,
    encoding: "utf8",
    timeout: 60000,
  });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
}

beforeAll(async () => {
  admin = await connect(adminUrl());
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`create database ${DB} owner "${OWNER.user}"`);
});
afterAll(async () => {
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.end();
  dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
});

describe("Migration applies on an empty database", () => {
  it("applies all migrations as the owner role and grants the app role; a second run is a no-op", async () => {
    const url = connString(OWNER.user, OWNER.password, DB);
    const first = runMigrate(url);
    expect(first.status, first.out).toBe(0);
    expect(first.out).toMatch(/applied|have been successfully applied/i);

    const db = await connect(adminUrl(DB));
    try {
      const t = await db.query(`select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_name <> '_prisma_migrations'`);
      expect(t.rows[0].n).toBe(7);
      const g = await db.query(
        `select has_table_privilege('kas_app','entries','select,insert,update,delete') as entries_rw,
                has_table_privilege('kas_app','users','select') as users_r,
                has_table_privilege('kas_app','users','insert') as users_w,
                has_table_privilege('kas_app','invites','select') as invites_r,
                has_function_privilege('kas_app','find_session(bytea)','execute') as find_ok`,
      );
      expect(g.rows[0]).toEqual({ entries_rw: true, users_r: true, users_w: false, invites_r: false, find_ok: true });
    } finally {
      await db.end();
    }

    const second = runMigrate(url);
    expect(second.status, second.out).toBe(0);
    expect(second.out).toMatch(/No pending migrations|already in sync/i);
  });
});

describe("Migrate command fails loudly and safely", () => {
  it("exits non-zero for an unreachable database and never prints the password", () => {
    const canary = "pw-must-not-leak-4242"; // synthetic
    const u = new URL("postgresql://placeholder");
    u.hostname = "127.0.0.1";
    u.port = "1";
    u.username = "kas";
    u.password = canary;
    u.pathname = "/kas";
    const r = runMigrate(u.toString());
    expect(r.status).not.toBe(0);
    expect(r.out).not.toContain(canary);
  });

  it("exits non-zero when MIGRATE_DATABASE_URL is missing instead of using another credential", () => {
    const dir = mkdtempSync(join(tmpdir(), "migrate-"));
    dirs.push(dir);
    const file = join(dir, "migrate.env");
    writeFileSync(file, `DATABASE_URL=${connString("kas_app", "x", DB)}\n`);
    const env = { ...process.env };
    delete env.MIGRATE_DATABASE_URL;
    const r = spawnSync(process.execPath, [`--env-file=${file}`, "node_modules/prisma/build/index.js", "migrate", "deploy"], { env, encoding: "utf8", timeout: 60000 });
    expect(r.status).not.toBe(0);
  });
});
