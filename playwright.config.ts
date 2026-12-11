import { defineConfig, devices } from "@playwright/test";

const STOREFRONT_URL = process.env.STOREFRONT_URL || "http://localhost:3000";
const OWNER_URL = process.env.OWNER_URL || "http://localhost:3001";
const START_SERVERS = process.env.PLAYWRIGHT_START_SERVERS === "true";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  use: {
    baseURL: STOREFRONT_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
  projects: [
    {
      name: "desktop-chrome",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "tablet-viewport",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 768, height: 1024 },
      },
    },
    {
      name: "mobile-viewport",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  ...(START_SERVERS
    ? {
        webServer: [
          {
            command: "npm run dev:storefront",
            url: STOREFRONT_URL,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
          {
            command: "npm run dev:owner",
            url: OWNER_URL,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
        ],
      }
    : {}),
});
