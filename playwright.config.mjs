import { defineConfig } from "@playwright/test";
import path from "node:path";
import { mkdirSync } from "node:fs";
mkdirSync("artifacts", { recursive: true });

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.mjs",
  timeout: 30000,
  expect: { timeout: 7000 },
  workers: 1,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4174",
    timezoneId: "Asia/Manila",
    launchOptions: { channel: process.env.PLAYWRIGHT_CHANNEL || "chromium" },
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command: "node server.js",
    url: "http://127.0.0.1:4174/api/health",
    reuseExistingServer: false,
    env: {
      PORT: "4174",
      DB_PATH: path.resolve("artifacts/e2e.db"),
      STATIC_DIR: path.resolve("dist"),
    },
  },
});
