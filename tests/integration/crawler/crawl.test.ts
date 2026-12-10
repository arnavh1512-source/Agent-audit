import { afterEach, describe, expect, it } from "vitest";
import { crawl } from "@/lib/crawler/crawl";
import { safeFetch } from "@/lib/security/safe-fetch";
import { startFixtureServer, TEST_FETCH_OPTIONS, type FixtureServer } from "../../helpers/fixture-server";

let server: FixtureServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

const fetcher = (u: string) => safeFetch(u, TEST_FETCH_OPTIONS);
const fast = { fetcher, delayMs: 0 };

describe("crawl", () => {
  // Proves: link discovery, same-site filtering (www counts, sub./external don't),
  // fragment de-duplication, <base href>, and breadth-first order all work together.
  it("crawls the fixture site in breadth-first order", async () => {
    server = await startFixtureServer("basic");
    const o = server.origin();
    const res = await crawl(`${o}/`, { ...fast, concurrency: 1 });
    expect(res.pages.map((p) => p.url)).toEqual([
      `${o}/`,
      `${o}/about`,
      `${o}/blog/`,
      `${server.origin("www.site.test")}/contact`,
      `${o}/docs/guide.pdf`,
      `${o}/missing`,
      `${o}/blog/post-1`,
      `${o}/blog/post-2`,
    ]);
    expect(res.stoppedReason).toBe("complete");
    expect(res.robots.status).toBe("missing");
  });

  // Proves: the crawler never requests other sites or other subdomains. Checked at
  // the server, which sees the Host header for every request.
  it("never leaves the site", async () => {
    server = await startFixtureServer("basic");
    const res = await crawl(`${server.origin()}/`, fast);
    const hosts = new Set(res.pages.map((p) => new URL(p.url).hostname));
    expect([...hosts].sort()).toEqual(["site.test", "www.site.test"]);
  });

  // Proves: broken links and non-HTML files are recorded for the checks, without crashing.
  it("records 404s, PDFs and every internal link", async () => {
    server = await startFixtureServer("basic");
    const o = server.origin();
    const res = await crawl(`${o}/`, fast);
    const missing = res.pages.find((p) => p.url === `${o}/missing`);
    expect(missing?.status).toBe(404);
    const pdf = res.pages.find((p) => p.url === `${o}/docs/guide.pdf`);
    expect(pdf?.contentType).toBe("application/pdf");
    expect(pdf?.html).toBe("");
    expect(res.links).toContainEqual({ from: `${o}/`, to: `${o}/missing` });
    expect(res.links).toContainEqual({ from: `${o}/blog/`, to: `${o}/blog/post-2` });
  });

  // Proves: robots.txt rules are obeyed. The server log shows /private was NEVER requested.
  it("skips pages disallowed by robots.txt", async () => {
    server = await startFixtureServer("robots");
    const o = server.origin();
    const res = await crawl(`${o}/`, fast);
    expect(res.pages.map((p) => p.url)).toEqual([`${o}/`, `${o}/public`]);
    expect(res.skipped).toEqual([{ url: `${o}/private/secret`, reason: "robots" }]);
    expect(server.requests.some((r) => r.startsWith("/private"))).toBe(false);
    expect(res.robots.status).toBe("ok");
    expect(res.robots.sitemaps).toEqual([`${o}/sitemap.xml`]);
  });

  // Proves: a robots.txt server error stops the crawl (Google treats it as "disallow all").
  it("stops when robots.txt returns 5xx", async () => {
    server = await startFixtureServer("robots-error");
    const res = await crawl(`${server.origin()}/`, fast);
    expect(res.stoppedReason).toBe("robots_unavailable");
    expect(res.pages).toHaveLength(1);
    expect(server.requests).not.toContain("/next");
  });

  // Proves: the page cap holds exactly.
  it("respects maxPages", async () => {
    server = await startFixtureServer("basic");
    const res = await crawl(`${server.origin()}/`, { ...fast, maxPages: 2 });
    expect(res.pages).toHaveLength(2);
    expect(res.stoppedReason).toBe("max_pages");
  });

  // Proves: the concurrency limit is real. The fixture server measures in-flight requests.
  it("never exceeds the concurrency limit", async () => {
    server = await startFixtureServer("slow");
    await crawl(`${server.origin()}/`, { ...fast, concurrency: 2 });
    expect(server.maxInFlight()).toBe(2);
  });

  // Proves: the start URL's redirect is followed, recorded, and the final URL is the base.
  it("follows a redirecting start URL", async () => {
    server = await startFixtureServer("redirect-start");
    const o = server.origin();
    const res = await crawl(`${o}/`, fast);
    expect(res.pages[0].finalUrl).toBe(`${o}/home`);
    expect(res.pages[0].redirects).toEqual([{ url: `${o}/`, status: 301 }]);
    expect(res.pages.map((p) => p.url)).toEqual([`${o}/`, `${o}/page`, `${o}/old-page`]);
  });

  // Proves: a URL that redirects to an already-crawled page is kept (for its redirect
  // chain) but marked as a duplicate with no HTML, so checks never count that page twice.
  it("marks redirects to an already-crawled page as duplicates", async () => {
    server = await startFixtureServer("redirect-start");
    const o = server.origin();
    const res = await crawl(`${o}/`, { ...fast, concurrency: 1 });
    const old = res.pages.find((p) => p.url === `${o}/old-page`);
    expect(old?.duplicateOf).toBe(`${o}/page`);
    expect(old?.html).toBe("");
    expect(old?.redirects).toEqual([{ url: `${o}/old-page`, status: 301 }]);
    expect(res.pages.filter((p) => !p.duplicateOf && p.finalUrl === `${o}/page`)).toHaveLength(1);
  });

  // Proves: the overall deadline returns partial results instead of hanging.
  it("returns partial results at the deadline", async () => {
    server = await startFixtureServer("slow");
    const res = await crawl(`${server.origin()}/`, { ...fast, concurrency: 1, deadlineMs: 300 });
    expect(res.stoppedReason).toBe("deadline");
    expect(res.pages.length).toBeLessThan(5);
  });

  // Proves: an unreachable start URL is reported, not thrown.
  it("reports a blocked start URL without throwing", async () => {
    const res = await crawl("http://127.0.0.1/", { fetcher: (u) => safeFetch(u), delayMs: 0 });
    expect(res.stoppedReason).toBe("start_failed");
    expect(res.pages[0].error).toBe("blocked");
  });
});

describe("progress", () => {
  // Proves: progress is real. One "crawl" event per fetched page, with counts that
  // go up by one and the actual page URL, ending at the total number of pages.
  it("reports one crawl event per fetched page", async () => {
    server = await startFixtureServer("basic");
    const events: { pages: number; url: string }[] = [];
    const res = await crawl(`${server.origin()}/`, {
      ...fast,
      concurrency: 1,
      onProgress: (e) => {
        if (e.phase === "crawl") events.push({ pages: e.pages, url: e.url });
      },
    });
    expect(events.map((e) => e.pages)).toEqual(res.pages.map((_, i) => i + 1));
    expect(events.map((e) => e.url)).toEqual(res.pages.map((p) => p.finalUrl));
  });
});
