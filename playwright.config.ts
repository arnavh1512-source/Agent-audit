import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Fixture websites with known faults (tests/fixtures/sites) for the app to audit.
      command: "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/e2e/serve-fixtures.ts",
      url: "http://127.0.0.1:4104/",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      // e2e runs against a production build, the same thing users get.
      // AGENT_AUDIT_TEST_ALLOW_LOOPBACK lets the SSRF guard reach the local fixture
      // servers ONLY (loopback). It's ignored whenever VERCEL is set (SECURITY.md).
      command: `npm run build && npm run start -- -p ${PORT}`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      // NEXT_PUBLIC_SITE_URL makes canonicals, the sitemap and og:url match the test address,
      // so the "audit ourselves" test sees the same URLs a real deployment would.
      env: { AGENT_AUDIT_TEST_ALLOW_LOOPBACK: "1", NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${PORT}` },
    },
  ],
});
