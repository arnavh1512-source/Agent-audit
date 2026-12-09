import { expect, test } from "@playwright/test";

const bg = (page: import("@playwright/test").Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

// Proves: the toggle changes the theme attribute AND the tokens actually change
// the rendered colour (an attribute flip alone would pass even with broken CSS).
test("theme toggle switches colours", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const before = await bg(page);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await bg(page)).not.toBe(before);
  await expect(page.getByRole("button", { name: "Switch to light theme" })).toBeVisible();
});

// Proves: the saved theme is applied by the inline head script before any JS
// bundle runs (we block all .js files), i.e. there is no flash of the wrong theme.
test("saved theme applies before hydration", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.route(/\.js(\?|$)/, (route) => route.abort());
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

// Proves: with no saved choice, the OS dark preference is honoured.
test("system dark preference is the default", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const light = await bg(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => bg(page)).not.toBe(light);
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});
