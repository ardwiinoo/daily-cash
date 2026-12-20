import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { healthz } from "../../src/lib/api/healthz";
import { appUrl, connString } from "./env";

const pools: Pool[] = [];
const req = new Request("http://localhost/api/healthz");

afterAll(async () => {
  await Promise.all(pools.map((p) => p.end()));
});

describe("Health check", () => {
  it("Layanan sehat: 200 with status ok and no cookie needed", async () => {
    const pool = new Pool({ connectionString: appUrl(), max: 1 });
    pools.push(pool);
    const res = await healthz(req, async () => void (await pool.query("select 1")));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("Basis data mati: 503 and the body leaks no connection details", async () => {
    const dead = new Pool({ connectionString: connString("kas_app", "test_app_pw", "kas_test").replace(/:\d+\//, ":1/"), max: 1, connectionTimeoutMillis: 500 });
    pools.push(dead);
    const res = await healthz(req, async () => void (await dead.query("select 1")));
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(text).not.toMatch(/ECONNREFUSED|postgres|kas_app|test_app_pw|DATABASE_URL|127\.0\.0\.1/i);
    expect(JSON.parse(text)).toEqual({ status: "unavailable" });
  });

  it("is not cacheable", async () => {
    const res = await healthz(req, async () => undefined);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
