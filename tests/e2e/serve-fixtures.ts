// Starts fixture websites on fixed ports for Playwright (see playwright.config.ts).
// Run with: node tests/e2e/serve-fixtures.ts  (Node strips the TypeScript types)
import { startFixtureServer } from "../helpers/fixture-server.ts";

export const E2E_FIXTURES = { faulty: 4101, clean: 4102, xss: 4103, slow: 4104 } as const;

for (const [site, port] of Object.entries(E2E_FIXTURES)) {
  await startFixtureServer(site, port);
  console.log(`fixture "${site}" on http://127.0.0.1:${port}/`);
}
