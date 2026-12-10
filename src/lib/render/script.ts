/**
 * The browser script (spec 22). Runs in an isolated Vercel Sandbox in production, and as a
 * child process in tests. Plain ESM so it runs with `node` and no build step.
 *
 * Network rules, inside the browser (the sandbox's network policy enforces the same outside it):
 * - only http(s) requests to the audited site's own origin (www counts) are allowed;
 * - images, fonts and media are never loaded (the checks don't need them);
 * - WebSockets, service workers and downloads are blocked; WebRTC is limited to the proxy path.
 *
 * Input (JSON file, argv[2]): { startUrl, maxPages, timeBudgetMs, perPageTimeoutMs, robotsTxt, userAgent }
 * Output (JSON file, argv[3]): { pages: [{ url, finalUrl, status, html }], blocked: string[], notRendered: string[] }
 */
export const RENDER_SCRIPT = String.raw`
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import robotsParser from "robots-parser";

const input = JSON.parse(readFileSync(process.argv[2], "utf8"));
const start = new URL(input.startUrl);
const bare = (h) => h.toLowerCase().replace(/^www\./, "");
const sameSite = (u) => {
  try {
    const x = new URL(u);
    return (x.protocol === "http:" || x.protocol === "https:") && bare(x.hostname) === bare(start.hostname) && x.port === start.port;
  } catch {
    return false;
  }
};
const robots = input.robotsTxt ? robotsParser(new URL("/robots.txt", start).href, input.robotsTxt) : null;
const allowed = (u) => !robots || robots.isAllowed(u, "AgentAuditBot") !== false;
const blocked = new Set();
const deadline = Date.now() + input.timeBudgetMs;

const browser = await chromium.launch({
  args: [
    "--disable-dev-shm-usage",
    "--disable-background-networking",
    "--dns-prefetch-disable",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--webrtc-ip-handling-policy=disable_non_proxied_udp",
  ],
});
const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false, userAgent: input.userAgent });
await context.route("**/*", (route) => {
  const req = route.request();
  if (!sameSite(req.url())) {
    blocked.add(req.url());
    return route.abort("blockedbyclient");
  }
  if (["image", "font", "media"].includes(req.resourceType())) return route.abort("blockedbyclient");
  return route.continue();
});
await context.routeWebSocket(/.*/, (ws) => {
  blocked.add(ws.url());
  ws.close();
});

const clean = (u) => u.split("#")[0];
const queue = [clean(input.startUrl)];
const seen = new Set(queue);
const pages = [];
while (queue.length && pages.length < input.maxPages && Date.now() < deadline) {
  const url = queue.shift();
  const page = await context.newPage();
  let status = null;
  page.on("response", (r) => {
    if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) status = r.status();
  });
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: Math.max(1000, Math.min(input.perPageTimeoutMs, deadline - Date.now())) });
  } catch {
    // Timed out waiting for the network to go quiet: keep whatever rendered.
  }
  let html = "";
  let finalUrl = url;
  try {
    finalUrl = clean(page.url());
    html = (await page.content()).slice(0, 2000000);
    // $$eval is Playwright's "query the page" helper, not JavaScript eval().
    const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.href));
    for (const h of hrefs) {
      const u = clean(h);
      if (sameSite(u) && !seen.has(u) && allowed(u)) {
        seen.add(u);
        queue.push(u);
      }
    }
  } catch {
    // The page crashed or navigated away: record what we have.
  }
  pages.push({ url, finalUrl, status, html });
  await page.close();
}
await browser.close();
writeFileSync(process.argv[3], JSON.stringify({ pages, blocked: [...blocked], notRendered: queue }));
`;
