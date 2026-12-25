import { defineConfig, devices } from "@playwright/test";
import base from "../../playwright.config";

// Tests of the repository that ran out of time in Safari's engine, with time to spare.
export default defineConfig({
  ...base,
  testDir: "../../tests/e2e",
  retries: 0,
  workers: Number(process.env.TOGETHER ?? 3),
  timeout: 100_000,
  reporter: "list",
  webServer: undefined,
  use: { ...base.use, trace: "off", screenshot: "off" },
  projects: [
    { name: "computer", use: { ...devices["Desktop Safari"] } },
    { name: "phone", use: { ...devices["iPhone 14"] } },
  ],
});
