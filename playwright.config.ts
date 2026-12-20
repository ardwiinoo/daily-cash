import { defineConfig } from "@playwright/test";

// e2e is pinned to Asia/Jakarta and id-ID; also verified with TZ=UTC on the host
// (the browser context stays on Jakarta, so results must not depend on the machine zone).
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:3003",
    timezoneId: "Asia/Jakarta",
    locale: "id-ID",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: {
    command: "npm run start",
    url: "http://127.0.0.1:3003/galeri",
    reuseExistingServer: !process.env.CI,
    env: { KAS_GALLERY: "1", PORT: "3003", HOSTNAME: "127.0.0.1" },
  },
});
