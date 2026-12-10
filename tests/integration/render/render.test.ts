import { afterEach, describe, expect, it, vi } from "vitest";
import { runAudit } from "@/lib/audit/run";
import { localRenderer } from "@/lib/render/local";
import { RENDER_DEFAULTS, RenderUnavailableError } from "@/lib/render/types";
import { startFixtureServer, TEST_FETCH_OPTIONS, type FixtureServer } from "../../helpers/fixture-server";

// Spec 22. These run the real render script in a real headless Chromium (local child
// process). Fixture servers are addressed as 127.0.0.1:<port>, because Chromium can't
// resolve the *.test names our Node tests use.
const servers: FixtureServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => s.close()));
});
const start = async (site: string) => {
  const s = await startFixtureServer(site);
  servers.push(s);
  return s;
};
const input = (startUrl: string) => ({ ...RENDER_DEFAULTS, startUrl, robotsTxt: null, userAgent: "AgentAuditBot (test)" });

describe("browser rendering (spec 22)", () => {
  // Proves (T1): a site built entirely in the browser is seen properly: the rendered title
  // and the links JavaScript created are found, and the linked pages are rendered too.
  it("renders a JavaScript-built site and follows its links", async () => {
    const s = await start("spa-js");
    const o = s.origin("127.0.0.1");
    const out = await localRenderer(input(`${o}/`));
    expect(out.pages.map((p) => p.url).sort()).toEqual([`${o}/`, `${o}/a`, `${o}/b`, `${o}/missing-only-in-js`].sort());
    const home = out.pages.find((p) => p.url === `${o}/`)!;
    expect(home.status).toBe(200);
    expect(home.html).toContain("<title>Rendered home page of the JavaScript fixture site</title>");
  }, 60_000);

  // Proves (T2, T3): a hostile page's requests to another local server, a cloud metadata
  // address, an off-site host and a WebSocket never leave the browser: each is blocked and
  // the other server receives nothing.
  it("blocks every request that isn't to the audited site", async () => {
    const other = await start("clean");
    const s = await start("spa-hostile");
    const target = other.origin("127.0.0.1");
    const out = await localRenderer(input(`${s.origin("127.0.0.1")}/?other=${encodeURIComponent(target)}`));
    expect(out.pages).toHaveLength(1);
    expect(other.requests).toEqual([]);
    for (const u of [`${target}/private`, "http://169.254.169.254/latest/meta-data/", "http://external.test/steal", `${target.replace("http", "ws")}/ws`])
      expect(out.blocked, u).toContain(u);
  }, 60_000);
});

describe("audits with browser rendering (spec 22)", () => {
  const crawlOpts = { fetchOptions: TEST_FETCH_OPTIONS, delayMs: 0 };

  // Proves (T1): end to end, a JavaScript-built site is audited from its rendered pages:
  // 3 pages audited instead of 1, its titles seen, and a broken link that only exists in
  // the rendered page is found.
  it("audits a JavaScript-built site from its rendered pages", async () => {
    const s = await start("spa-js");
    const o = s.origin("127.0.0.1");
    const res = await runAudit(`${o}/`, { crawl: crawlOpts, collect: { checkHttps: false }, render: localRenderer });
    expect(res.pagesAudited).toBe(3);
    expect(res.coverage).toMatchObject({ rendering: "used", likelyClientRendered: false });
    expect(res.issues.filter((i) => i.id === "broken-link").map((i) => i.url)).toEqual([`${o}/missing-only-in-js`]);
    expect(res.issues.filter((i) => i.id === "title-missing")).toEqual([]);
  }, 90_000);

  // Proves (T4): normal server-rendered sites never start a browser (fast path, same results).
  it("never renders a normal server-rendered site", async () => {
    const s = await start("clean");
    const render = vi.fn(localRenderer);
    const res = await runAudit(`${s.origin("127.0.0.1")}/`, { crawl: crawlOpts, collect: { checkHttps: false }, render });
    expect(render).not.toHaveBeenCalled();
    expect(res.issues).toEqual([]);
    expect(res.coverage).toMatchObject({ rendering: "not-needed", complete: true });
  });

  // Proves (T5): fail safe. If rendering is unavailable, the audit still completes in
  // HTML-only mode and the coverage says why.
  it("falls back to HTML-only when rendering is unavailable", async () => {
    const s = await start("spa-js");
    const render = vi.fn(async () => {
      throw new RenderUnavailableError("browser rendering is warming up");
    });
    const res = await runAudit(`${s.origin("127.0.0.1")}/`, { crawl: crawlOpts, collect: { checkHttps: false }, render });
    expect(render).toHaveBeenCalledOnce();
    expect(res.pagesAudited).toBe(1);
    expect(res.coverage).toMatchObject({ rendering: "unavailable", renderingNote: "browser rendering is warming up", likelyClientRendered: true, complete: false });
  });
});
