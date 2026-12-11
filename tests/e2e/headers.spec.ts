import { expect, test } from "@playwright/test";

// Proves: every page ships the security headers (CSP, no framing, nosniff, referrer and
// permissions policies) and doesn't advertise the framework.
test("security headers are set", async ({ request }) => {
  for (const path of ["/", "/audit", "/report/doesNotExist", "/robots.txt"]) {
    const h = (await request.get(path)).headers();
    expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(h["content-security-policy"], path).toContain("object-src 'none'");
    expect(h["content-security-policy"], path).not.toContain("unsafe-eval");
    expect(h["x-frame-options"], path).toBe("DENY");
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"], path).toContain("camera=()");
    expect(h["x-powered-by"], path).toBeUndefined();
  }
});

// Proves: the CSP is strict enough to matter but doesn't break the app: pages render,
// the theme toggle and the audit form work, and the browser reports zero CSP violations.
test("CSP doesn't break any page", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
  });
  for (const path of ["/", "/audit", "/design-check", "/bot"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.getByRole("button", { name: /mode$/ }).click();
  await page.goto("/design-check");
  await page.getByRole("button", { name: "Load an example" }).click();
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByRole("heading", { name: /hard-coded colours found/ })).toBeVisible();
  expect(violations).toEqual([]);
});

