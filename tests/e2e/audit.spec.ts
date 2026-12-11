import { expect, test } from "@playwright/test";

// Each test gets its own client IP header so the 5-per-hour rate limit (shared by
// the whole server process) never makes tests depend on each other.
test.beforeEach(async ({ context }, testInfo) => {
  await context.setExtraHTTPHeaders({ "x-real-ip": `203.0.113.${testInfo.workerIndex * 10 + testInfo.retry + 1 + testInfo.title.length}` });
});

// Proves: the whole product works in a real browser against a production build:
// form → API → crawl of a real (local) site → saved report → report page, with the
// planted faults visible, a fix prompt, and a share link that reloads the same report.
test("audit a faulty site and read the report", async ({ page }) => {
  await page.goto("/audit");
  await page.getByLabel("Website address").fill("http://127.0.0.1:4101/");
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.waitForURL(/\/report\/[A-Za-z0-9_-]{12}$/, { timeout: 90_000 });

  await expect(page.getByRole("heading", { level: 1 })).toContainText("127.0.0.1:4101");
  const score = page.getByTestId("score");
  await expect(score).toBeVisible();
  const scoreText = await score.textContent();
  expect(Number(scoreText)).toBeLessThan(50); // 5 critical types: broken link, canonical loop/target, redirect loop, https

  // A planted fault, its explanation and its fix prompt.
  const brokenLink = page.locator("li", { has: page.getByText("Link leads to a missing page", { exact: true }) });
  await brokenLink.locator("summary").click();
  await expect(brokenLink.getByText(/\/missing returns 404/).first()).toBeVisible(); // also appears inside the prompt
  await expect(brokenLink.locator("pre")).toContainText("Fix this issue on my website");
  await expect(brokenLink.getByRole("button", { name: "Copy prompt" })).toBeVisible();

  // The share link loads the same report.
  const reportUrl = page.url();
  await page.goto(reportUrl);
  await expect(page.getByTestId("score")).toHaveText(scoreText!);
});

// Proves: the SSRF guard is wired into the real API, not just unit-tested: a private
// address is refused with a clear message, even though the test loopback flag is on.
test("refuses a private network address", async ({ page }) => {
  await page.goto("/audit");
  await page.getByLabel("Website address").fill("http://10.0.0.1/");
  await page.getByRole("button", { name: "Run audit" }).click();
  // (Next.js adds its own role="alert" route announcer, so target our error box by id.)
  await expect(page.locator("#audit-error")).toContainText("is not public (private)");
  await expect(page).toHaveURL(/\/audit$/);
});

// Proves: hostile text from an audited site is shown as text, never run as HTML or
// script, on our report page (SECURITY.md row 13).
test("renders scraped text safely", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await page.goto("/audit");
  await page.getByLabel("Website address").fill("http://127.0.0.1:4103/");
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.waitForURL(/\/report\//, { timeout: 90_000 });
  const entry = page.locator("li", { has: page.getByText("Title is too long", { exact: true }) });
  await entry.locator("summary").click();
  await expect(entry.getByText(/<img src=x onerror=/).first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  expect(await page.locator("img[src='x']").count()).toBe(0);
  expect(dialogs).toEqual([]);
});

// Proves: an unknown report id shows the friendly not-found page and is marked noindex.
// (The HTTP status is 200, not 404: the page streams, so the status is sent before the
// lookup finishes. Next.js adds the noindex tag instead. See PR #10 risks.)
test("unknown report shows not found", async ({ page }) => {
  await page.goto("/report/doesNotExist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});

// Proves: progress is visible while the audit runs (a slow site makes the crawl last
// long enough to see), with a progress bar, and the flow still ends on the report.
test("shows live progress while auditing", async ({ page }) => {
  await page.goto("/audit");
  await page.getByLabel("Website address").fill("http://127.0.0.1:4104/");
  await page.getByRole("button", { name: "Run audit" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Crawled \d+ pages?/ })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Audit progress" })).toBeVisible();
  await page.waitForURL(/\/report\//, { timeout: 90_000 });
});

// Proves: going Back from a report to the audit page shows an empty, ready form (no stuck
// "Auditing…" button, no leftover address), ready for a different site. Next.js keeps the hidden page's state (cacheComponents + Activity),
// so the form must reset itself when it's hidden (reported by Arnav, 2026-12-11).
test("the form is ready again after going back from a report", async ({ page }) => {
  await page.goto("/audit");
  await page.getByLabel("Website address").fill("http://127.0.0.1:4102/");
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.waitForURL(/\/report\/[A-Za-z0-9_-]{12}$/, { timeout: 90_000 });
  await page.goBack();
  await expect(page).toHaveURL(/\/audit$/);
  await expect(page.getByRole("button", { name: "Run audit" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Auditing…" })).toHaveCount(0);
  await expect(page.getByText("Saving your report")).toHaveCount(0);
  await expect(page.getByLabel("Website address")).toHaveValue("");
});

// Proves (spec 27, T5): a report with several problems offers one prompt for all of them, and
// the copy button puts exactly that prompt on the clipboard.
test("copies one prompt with all the fixes", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/audit");
  await page.getByLabel("Website address").fill("http://127.0.0.1:4101/");
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.waitForURL(/\/report\/[A-Za-z0-9_-]{12}$/, { timeout: 90_000 });
  const box = page.getByTestId("all-fixes");
  await expect(box.getByRole("heading", { name: "Fix everything at once" })).toBeVisible();
  await box.getByRole("button", { name: "Copy all fixes" }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(/^Fix these \d+ problems on my website http:\/\/127\.0\.0\.1:4101\//);
  await box.getByText("Show the prompt").click();
  await expect(box.locator("pre")).toHaveText(copied);
});
