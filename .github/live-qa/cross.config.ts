import { defineConfig, devices } from "@playwright/test";
import base from "../../playwright.config";

// The repository's own browser tests, in Safari's engine and in Firefox.
const safari = process.env.ENGINE === "webkit";
const computer = safari ? devices["Desktop Safari"] : devices["Desktop Firefox"];
const phone = safari
  ? devices["iPhone 14"]
  : { ...devices["Desktop Firefox"], viewport: { width: 390, height: 760 }, hasTouch: true };

export default defineConfig({
  ...base,
  testDir: "../../tests/e2e",
  retries: 1,
  workers: 4,
  reporter: "list",
  webServer: undefined,
  use: { ...base.use, trace: "off", screenshot: "off" },
  // These three talk to Chrome itself.
  grepInvert: /own font|enlarged in the browser|visible scroll bar/,
  projects: [
    { name: "desktop-chromium", use: { ...computer } },
    { name: "mobile-chromium", use: { ...phone } },
    { name: "mobile-small-chromium", use: { ...phone, viewport: { width: 360, height: 800 } } },
  ],
});
