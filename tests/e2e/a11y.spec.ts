import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function scan(page: import("@playwright/test").Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

// Proves: every public page meets WCAG 2.1 AA as far as automated checks can tell
// (contrast, labels, landmarks, names), in BOTH themes, so dark mode isn't an afterthought.
for (const scheme of ["light", "dark"] as const) {
  for (const path of ["/", "/audit", "/design-check", "/watch", "/bot"]) {
    test(`${path} has no WCAG A/AA violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      expect(await scan(page)).toEqual([]);
    });
  }
}

// Proves: the report page is accessible with every problem panel OPEN (Lighthouse only
// sees them closed), including severity badges, prompts and copy buttons, in both themes.
test("report page with all panels open has no WCAG A/AA violations", async ({ page, request }) => {
  const res = await request.post("/api/audit", { data: { url: "http://127.0.0.1:4101/" }, headers: { "x-real-ip": "203.0.113.240" } });
  const { id } = await res.json();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`/report/${id}`);
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => d.setAttribute("open", "")));
    expect(await scan(page), scheme).toEqual([]);
  }
});

// Proves: the Design Check results table is accessible once results are shown.
test("design check results have no WCAG A/AA violations", async ({ page }) => {
  await page.goto("/design-check");
  await page.getByRole("button", { name: "Load an example" }).click();
  await page.getByRole("button", { name: "Check" }).click();
  expect(await scan(page)).toEqual([]);
});

// Proves (spec 26, T8): a site's second audit shows the "Changes since the last audit" box,
// linking to the first report, and the page stays accessible with every panel open.
test("second audit shows changes since the last audit", async ({ page, request }) => {
  const audit = async () => (await (await request.post("/api/audit", { data: { url: "http://127.0.0.1:4102/" }, headers: { "x-real-ip": "203.0.113.241" } })).json()).id as string;
  const first = await audit();
  const second = await audit();
  await page.goto(`/report/${second}`);
  const box = page.getByTestId("changes");
  await expect(box).toContainText("Changes since the last audit");
  await expect(box.getByRole("link", { name: "Previous report" })).toHaveAttribute("href", `/report/${first}`);
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => d.setAttribute("open", "")));
  expect(await scan(page)).toEqual([]);
});
