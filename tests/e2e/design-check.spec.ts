import { expect, test } from "@playwright/test";

// Proves: the Design Check works in a real browser: pasted code is analysed and
// each finding shows with its suggested semantic token and a fix prompt.
test("finds hard-coded colours in pasted code", async ({ page }) => {
  await page.goto("/design-check");
  await page.getByLabel("CSS, Tailwind classes or JSX").fill('<a className="bg-emerald-500 text-white">\n.x { color: #333; }');
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByRole("heading", { name: "3 hard-coded colours found" })).toBeVisible();
  const row = page.getByRole("row", { name: /bg-emerald-500/ });
  await expect(row).toContainText("bg-success");
  await expect(page.locator("pre")).toContainText("Replace hard-coded colours with semantic design tokens");
});

// Proves: correct code gets a clean result (no false alarms in the UI).
test("reports clean code as clean", async ({ page }) => {
  await page.goto("/design-check");
  await page.getByLabel("CSS, Tailwind classes or JSX").fill('<a className="bg-primary text-primary-foreground">');
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByRole("heading", { name: "No hard-coded colours found" })).toBeVisible();
});
