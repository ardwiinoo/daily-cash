import { defineConfig, devices } from "@playwright/test";

// Dijalankan lewat `npm run test:e2e` (tests/e2e/run.mjs menyiapkan basis data uji dan env).
const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `node node_modules/next/dist/bin/next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/healthz`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
