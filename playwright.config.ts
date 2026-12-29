import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test/e2e",
  timeout: 30_000,
  use: { viewport: { width: 1280, height: 720 }, trace: "off" },
  webServer: {
    command: "bun src/main.ts --no-midi --port 7349",
    url: "http://127.0.0.1:7349/state",
    reuseExistingServer: false,
  },
  // One controller, so one pair of hands at a time.
  workers: 1,
});
