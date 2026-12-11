import { expect, test } from "@playwright/test";

// Proves: Agent Audit's own site passes Agent Audit. The production build is crawled
// by the product itself (all public pages, robots.txt, sitemap, OG, JSON-LD) and the
// ONLY issue is https-missing, because the local test server is plain HTTP.
test("our own site passes our own audit", async ({ page, request }) => {
  const res = await request.post("/api/audit", { data: { url: "http://127.0.0.1:3100/" }, headers: { "x-real-ip": "203.0.113.250" } });
  expect(res.status()).toBe(201);
  const { id } = await res.json();
  await page.goto(`/report/${id}`);
  await expect(page.getByTestId("score")).toHaveText("85");
  const entries = page.locator("section[aria-labelledby^='h-'] details > summary .font-semibold");
  await expect(entries).toHaveText(["Site isn't using HTTPS"]);
  await expect(page.getByText(/pages? audited/)).toContainText("5 pages audited");
});

// Proves: robots.txt keeps API routes and user-generated reports out of search, and
// the sitemap lists exactly the public pages.
test("robots.txt and sitemap are correct", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /api/");
  expect(robots).toContain("Disallow: /report/");
  expect(robots).toContain("Sitemap: http://127.0.0.1:3100/sitemap.xml");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  expect(locs).toEqual(["/", "/audit", "/design-check", "/watch", "/bot"].map((p) => `http://127.0.0.1:3100${p}`));
});
