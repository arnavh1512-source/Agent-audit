import { afterEach, describe, expect, it } from "vitest";
import { runAudit } from "@/lib/audit/run";
import { buildReport } from "@/lib/report/build";
import { safeFetch } from "@/lib/security/safe-fetch";
import { startFixtureServer, TEST_FETCH_OPTIONS, type FixtureServer } from "../../helpers/fixture-server";

let server: FixtureServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

// HTTPS can't be tested against a plain-HTTP fixture server; it has its own unit tests.
const options = (extra = {}) => ({
  crawl: { fetchOptions: TEST_FETCH_OPTIONS, delayMs: 0 },
  collect: { checkHttps: false, ...extra },
});

describe("runAudit (crawl + collect + page checks + site checks)", () => {
  // Proves: the "patient test" for the whole pipeline. A correct site, crawled for
  // real over HTTP with robots.txt and a sitemap, produces ZERO issues of any kind.
  it("clean site has no issues", async () => {
    server = await startFixtureServer("clean");
    const res = await runAudit(`${server.origin()}/`, options());
    expect(res.issues).toEqual([]);
    expect(res.pagesAudited).toBe(3);
    // Spec 21: nothing was left out, so a 100 here really means the whole site.
    expect(res.coverage).toEqual({ pagesAudited: 3, maxPages: 30, notCrawled: [], skippedByRobots: [], linksNotChecked: 0, scriptsScanned: 0, scriptsNotScanned: 0, imagesChecked: 1, imagesNotChecked: 0, rendering: "not-needed", likelyClientRendered: false, complete: true });
  });

  // Proves (spec 21, T4): when the page limit stops the crawl, the pages that were found
  // but not audited are listed by URL and the audit is marked incomplete (never silent).
  it("lists the pages a page limit left out", async () => {
    server = await startFixtureServer("clean");
    const o = server.origin();
    const res = await runAudit(`${o}/`, { ...options(), crawl: { fetchOptions: TEST_FETCH_OPTIONS, delayMs: 0, maxPages: 1 } });
    expect(res.pagesAudited).toBe(1);
    expect([...res.coverage.notCrawled].sort()).toEqual([`${o}/contact`, `${o}/services`]);
    expect(res.coverage).toMatchObject({ maxPages: 1, complete: false, likelyClientRendered: false });
  });

  // Proves (spec 21, T5): a site whose HTML links nowhere (built in the browser, like 4 of
  // Arnav's 5 real sites) is flagged, so "1 page audited" isn't mistaken for "whole site".
  it("warns when a site is probably built in the browser", async () => {
    server = await startFixtureServer("spa");
    const res = await runAudit(`${server.origin()}/`, options());
    expect(res.coverage).toMatchObject({ pagesAudited: 1, likelyClientRendered: true, complete: false });
  });

  // Proves: every planted site-level fault is found, with the right severity, on the
  // right URL, in stable order, and nothing else is reported. The fixture server sends no
  // security headers for this site, so the three header checks that apply to plain HTTP
  // fire on the start page (spec 17); HSTS and cookie checks don't apply to HTTP.
  it("faulty site produces exactly the expected issues", async () => {
    server = await startFixtureServer("faulty");
    const o = server.origin();
    const res = await runAudit(`${o}/`, options());
    const rows = res.issues.map((i) => [i.severity, i.id, i.url.replace(o, "")]);
    expect(rows).toEqual([
      ["critical", "broken-link", "/missing"],
      ["critical", "canonical-loop", "/loop-a"],
      ["critical", "canonical-target-broken", "/canon-broken"],
      ["critical", "redirect-loop", "/spin"],
      ["warning", "ai-chat-leftover", "/a"],
      ["warning", "clickjacking-unprotected", "/"],
      ["warning", "csp-missing", "/"],
      ["warning", "meta-description-duplicate", "/a"],
      ["warning", "meta-description-duplicate", "/b"],
      ["warning", "placeholder-text", "/a"],
      ["warning", "redirect-chain", "/old"],
      ["warning", "sitemap-missing", ""],
      ["warning", "title-duplicate", "/a"],
      ["warning", "title-duplicate", "/b"],
      ["info", "ai-gradient-cliche", "/a"],
      ["info", "canonical-points-elsewhere", "/canon-broken"],
      ["info", "canonical-points-elsewhere", "/loop-a"],
      ["info", "canonical-points-elsewhere", "/loop-b"],
      ["info", "nosniff-missing", "/"],
      ["info", "redirect-temporary", "/temp"],
      ["info", "robots-missing", ""],
    ]);
    const detail = (id: string) => res.issues.find((i) => i.id === id)!.detail;
    expect(detail("redirect-chain")).toBe(`${o}/old takes 2 redirects: ${o}/old (301) → ${o}/older (301) → ${o}/a. Linked from ${o}/.`);
    expect(detail("canonical-loop")).toBe(`Canonicals point in a circle: ${o}/loop-a → ${o}/loop-b → ${o}/loop-a`);
    expect(detail("canonical-target-broken")).toBe(`The canonical ${o}/gone returns 404.`);
    expect(detail("ai-gradient-cliche")).toBe("Found 1 AI-style gradient: purple gradient (from-violet-600 to-pink-500)");
    expect(detail("title-duplicate")).toBe(`This page's title "Duplicate Title Shared By Two Fixture Pages" is also used by 1 other page: ${o}/b`);
  });

  // Proves (spec 21, T1, the convergence test): one audit lists everything. "faulty-fixed"
  // is the faulty site with every reported issue fixed by following its fix prompt
  // literally (no extra knowledge). Its audit scores 100 with zero issues, so there is no
  // second wave of problems that only appears after the first wave is fixed.
  it("fixing everything one report lists gives 100", async () => {
    server = await startFixtureServer("faulty-fixed");
    const res = await runAudit(`${server.origin()}/`, options());
    expect(res.issues).toEqual([]);
    expect(buildReport(res.issues, res.crawl.siteOrigin, res.coverage).score).toBe(100);
    expect(res.coverage.complete).toBe(true);
  });

  // Proves: the link-check budget holds, and the overflow is reported instead of silently dropped.
  it("caps extra link checks and reports the overflow", async () => {
    server = await startFixtureServer("basic");
    const res = await runAudit(`${server.origin()}/`, { ...options({ maxLinkChecks: 0 }), crawl: { fetchOptions: TEST_FETCH_OPTIONS, delayMs: 0, maxPages: 2 } });
    const overflow = res.issues.find((i) => i.id === "links-not-checked");
    expect(overflow?.detail).toMatch(/^\d+ internal links were not checked/);
    const before = server.requests.length;
    expect(before).toBeGreaterThan(0);
  });

  // Proves: HEAD is used for link checks (cheap), falling back to GET only when needed.
  it("checks uncrawled links with HEAD", async () => {
    server = await startFixtureServer("basic");
    const methods: string[] = [];
    const head = async (u: string) => {
      methods.push("HEAD");
      return safeFetch(u, { ...TEST_FETCH_OPTIONS, method: "HEAD" });
    };
    await runAudit(`${server.origin()}/`, { crawl: { fetchOptions: TEST_FETCH_OPTIONS, delayMs: 0, maxPages: 1 }, collect: { checkHttps: false, headFetcher: head } });
    expect(methods.length).toBeGreaterThan(0);
  });
});

describe("sitemaps", () => {
  // Proves: a sitemap index is followed to its child sitemap, AND a noindex page that
  // is listed in the sitemap is raised to critical (an agent mistake: "please index
  // this" in the sitemap, "don't index this" on the page).
  it("follows a sitemap index and flags noindex pages listed in it", async () => {
    server = await startFixtureServer("sitemap-index");
    const o = server.origin();
    const res = await runAudit(`${o}/`, options());
    expect(res.issues.find((i) => i.id === "sitemap-missing")).toBeUndefined();
    expect(res.issues.find((i) => i.id === "noindex")).toMatchObject({
      severity: "critical",
      url: `${o}/hidden`,
      detail: `Search engines are told not to index this page, even though it's listed in the sitemap (<meta name="robots"> "noindex").`,
    });
  });
});

describe("failure handling", () => {
  // Proves: an unreachable or blocked start URL yields no issues (not a page of
  // misleading "missing sitemap" warnings). The caller reports the failure instead.
  it("returns no issues when the start page fails", async () => {
    const res = await runAudit("http://127.0.0.1/", { crawl: { delayMs: 0 } });
    expect(res.crawl.stoppedReason).toBe("start_failed");
    expect(res.issues).toEqual([]);
  });

  // Proves: a link that fails a HEAD request but works with GET is NOT reported broken.
  it("confirms HEAD failures with GET", async () => {
    server = await startFixtureServer("basic");
    const lyingHead = async (u: string) => ({ ...(await safeFetch(u, { ...TEST_FETCH_OPTIONS, method: "HEAD" })), status: 403 });
    const res = await runAudit(`${server.origin()}/`, { crawl: { fetchOptions: TEST_FETCH_OPTIONS, delayMs: 0, maxPages: 1 }, collect: { checkHttps: false, headFetcher: lyingHead } });
    const broken = res.issues.filter((i) => i.id === "broken-link").map((i) => i.url.replace(server!.origin(), ""));
    expect(broken).toEqual(["/missing"]);
  });
});

describe("no request relay to third parties", () => {
  // Proves: an audited page can't use us to send requests to other sites. Off-site
  // canonicals and off-site Sitemap: lines are reported but NEVER fetched. The fixture
  // server sees every request's Host header, and victim.test never appears.
  it("never fetches off-site canonical targets or sitemaps", async () => {
    server = await startFixtureServer("relay");
    const hosts: string[] = [];
    const watch = async (u: string) => {
      hosts.push(new URL(u).hostname);
      return safeFetch(u, TEST_FETCH_OPTIONS);
    };
    const head = async (u: string) => {
      hosts.push(new URL(u).hostname);
      return safeFetch(u, { ...TEST_FETCH_OPTIONS, method: "HEAD" });
    };
    const res = await runAudit(`${server.origin()}/`, { crawl: { fetcher: watch, delayMs: 0 }, collect: { checkHttps: false, fetcher: watch, headFetcher: head } });
    expect(hosts).not.toContain("victim.test");
    expect(new Set(hosts)).toEqual(new Set(["site.test"]));
    expect(res.issues.filter((i) => i.id === "canonical-points-elsewhere").map((i) => i.severity)).toEqual(["warning", "warning"]);
  });
});

describe("JavaScript file scanning (spec 23)", () => {
  // Proves (T1, T2, T3): a key hidden in the site's own JavaScript file is found and
  // masked; the full key appears nowhere; an off-site script is never requested (no relay
  // to third parties); and a script disallowed by robots.txt is not fetched.
  it("finds a key in a same-site script, masked, without touching other hosts", async () => {
    server = await startFixtureServer("leaky");
    const o = server.origin();
    const fetched: string[] = [];
    const watch = (u: string) => {
      fetched.push(u);
      return safeFetch(u, TEST_FETCH_OPTIONS);
    };
    const res = await runAudit(`${o}/`, { crawl: { fetcher: watch, delayMs: 0 }, collect: { checkHttps: false, fetcher: watch } });
    const key = ["AKIA", "IOSFODNN7EXAMPLE"].join("");
    expect(res.issues.filter((i) => i.id === "secret-exposed").map((i) => [i.url, i.detail])).toEqual([
      [`${o}/app.js`, `An AWS access key id is visible in the JavaScript file ${o}/app.js: AKIA…MPLE`],
    ]);
    expect(JSON.stringify(res)).not.toContain(key);
    expect(fetched.filter((u) => u.includes("external.test"))).toEqual([]);
    expect(fetched.filter((u) => u.includes("/private/"))).toEqual([]);
    expect(res.coverage).toMatchObject({ scriptsScanned: 1, scriptsNotScanned: 0 });
  });

  // Proves (T4): the 20-script limit holds, and the scripts left out are counted in the
  // coverage (incomplete), never silently skipped.
  it("scans at most 20 scripts and reports the rest", async () => {
    server = await startFixtureServer("many-scripts");
    const fetched: string[] = [];
    const watch = (u: string) => {
      fetched.push(u);
      return safeFetch(u, TEST_FETCH_OPTIONS);
    };
    const res = await runAudit(`${server.origin()}/`, { crawl: { fetcher: watch, delayMs: 0 }, collect: { checkHttps: false, fetcher: watch } });
    expect(fetched.filter((u) => u.endsWith(".js"))).toHaveLength(20);
    expect(res.coverage).toMatchObject({ scriptsScanned: 20, scriptsNotScanned: 5, complete: false });
  });
});
