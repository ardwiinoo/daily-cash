import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

// Same synthetic test database settings as tests/db/env.ts (kept inline: the Docker build context
// has no tests/ directory, yet this file is type-checked there).
const pg = {
  host: process.env.TEST_PG_HOST ?? "127.0.0.1",
  port: process.env.TEST_PG_PORT ?? "54329",
};
const url = new URL("postgresql://localhost");
url.hostname = pg.host;
url.port = pg.port;
url.username = "kas_app";
url.password = "test_app_pw";
url.pathname = "/kas_e2e";
const e2eDatabaseUrl = url.toString();

// e2e is pinned to Asia/Jakarta and id-ID; also verified with TZ=UTC on the host
// (the browser context stays on Jakarta, so results must not depend on the machine zone).
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  workers: 2,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3003",
    timezoneId: "Asia/Jakarta",
    locale: "id-ID",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: [{ command: "node tests/e2e/fake-provider.mjs", url: "http://127.0.0.1:3998/models", reuseExistingServer: !process.env.CI }, {
    command: "npm run start",
    url: "http://127.0.0.1:3003/galeri",
    reuseExistingServer: !process.env.CI,
    env: {
      KAS_GALLERY: "1",
      KAS_E2E: "1", // accept an http Origin: the suite runs the production build on localhost
      PORT: "3003",
      HOSTNAME: "127.0.0.1",
      // Synthetic local/CI database created by tests/e2e/global-setup.ts.
      DATABASE_URL: e2eDatabaseUrl,
      // Throwaway push settings so the card shows as configured. No scheduler runs in the suite and nothing is ever sent.
      VAPID_PUBLIC_KEY: randomBytes(65).toString("base64url"),
      VAPID_PRIVATE_KEY: randomBytes(32).toString("base64url"),
      VAPID_SUBJECT: "mailto:uji@example.test",
      KAS_NO_SCHEDULER: "1",
      // Receipt scanning against the local stand-in: the first model always fails, so every scan also proves the fallback.
      SCAN_ENABLED: "1",
      SCAN_CHAIN: "opencode=rusak,opencode=uji",
      SCAN_DAILY_CAP: "5000", // shared by all tests that run at the same time
      OPENCODE_BASE_URL: "http://127.0.0.1:3998",
      OPENCODE_API_KEY: "uji",
    },
  }],
});
