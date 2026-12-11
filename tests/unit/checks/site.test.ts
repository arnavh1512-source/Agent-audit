import { describe, expect, it } from "vitest";
import type { UrlStatus } from "@/lib/audit/collect";
import { runSiteChecks, type SiteData } from "@/lib/checks/site";
import type { PageData } from "@/lib/checks/types";

const O = "https://s.test";
const page = (path: string, extra: Partial<PageData> = {}): PageData => ({
  url: `${O}${path}`,
  title: `Title ${path}`,
  metaDescription: `Description ${path}`,
  robotsMeta: "",
  canonicals: [`${O}${path}`],
  h1Count: 1,
  og: { title: "t", description: "d", image: "i", url: `${O}${path}` },
  jsonLd: [],
  images: [],
  hreflang: [],
  metaRefresh: null,
  lang: "en",
  viewport: "width=device-width, initial-scale=1",
  security: { insecureResources: [], insecureFormActions: [], passwordOnHttp: false, secrets: [] },
  slop: { text: "", classLists: [], css: [], emojiLabels: [] },
  ...extra,
});
const ok = (url: string, extra: Partial<UrlStatus> = {}): UrlStatus => ({ url, status: 200, redirects: [], finalUrl: url, error: null, ...extra });
const site = (extra: Partial<SiteData> = {}): SiteData => ({
  siteOrigin: O,
  pages: [page("/")],
  links: [],
  linkStatus: new Map(),
  canonicalStatus: new Map(),
  linksNotChecked: 0,
  robotsStatus: "ok",
  sitemap: { found: true, urls: [`${O}/`], sources: [`${O}/sitemap.xml`], problem: null },
  https: { checked: true, finalProtocol: "https:", httpRedirectsToHttps: true },
  crawl: { startUrl: `${O}/`, complete: true, disallowed: [] },
  imageSizes: [],
  ...extra,
});
const ids = (s: SiteData) => runSiteChecks(s).map((i) => i.id);

describe("site checks", () => {
  // Proves: a healthy site produces no site-level issues (patient test).
  it("healthy site → no issues", () => {
    expect(ids(site())).toEqual([]);
  });

  // Proves: duplicates are case-insensitive, and EVERY page sharing the title gets its own
  // issue naming all the others (spec 21: no cut-off lists, so one audit lists every page to fix).
  it("reports every page with a duplicate title, case-insensitively", () => {
    const pages = [page("/a", { title: "Same" }), page("/b", { title: "SAME" }), page("/c", { title: "same" }), page("/d")];
    const issues = runSiteChecks(site({ pages })).filter((i) => i.id === "title-duplicate");
    expect(issues.map((i) => [i.url, i.detail])).toEqual([
      [`${O}/a`, `This page's title "Same" is also used by 2 other pages: ${O}/b, ${O}/c`],
      [`${O}/b`, `This page's title "SAME" is also used by 2 other pages: ${O}/a, ${O}/c`],
      [`${O}/c`, `This page's title "same" is also used by 2 other pages: ${O}/a, ${O}/b`],
    ]);
  });

  // Proves (spec 21, T3): no cut-off at any size. 25 pages sharing a title give 25 issues,
  // and each lists all 24 others.
  it("lists all 25 pages sharing a title", () => {
    const pages = Array.from({ length: 25 }, (_, i) => page(`/p${i}`, { title: "Shared" }));
    const issues = runSiteChecks(site({ pages })).filter((i) => i.id === "title-duplicate");
    expect(issues.map((i) => i.url)).toEqual(pages.map((p) => p.url));
    for (const i of issues) for (const p of pages) if (p.url !== i.url) expect(i.detail).toContain(p.url);
  });

  // Proves: a self-referencing canonical is not a loop; a 3-page cycle is reported once.
  it("detects canonical cycles, once", () => {
    const pages = [page("/a", { canonicals: [`${O}/b`] }), page("/b", { canonicals: [`${O}/c`] }), page("/c", { canonicals: [`${O}/a`] })];
    const loops = runSiteChecks(site({ pages })).filter((i) => i.id === "canonical-loop");
    expect(loops).toHaveLength(1);
    expect(ids(site({ pages: [page("/x")] }))).not.toContain("canonical-loop");
  });

  // Proves: a canonical that redirects counts as broken, even though it eventually loads.
  it("flags canonicals that redirect", () => {
    const pages = [page("/a", { canonicals: [`${O}/b`] })];
    const canonicalStatus = new Map([[`${O}/b`, ok(`${O}/b`, { redirects: [{ url: `${O}/b`, status: 301 }], finalUrl: `${O}/c` })]]);
    expect(runSiteChecks(site({ pages, canonicalStatus }))[0]).toMatchObject({ id: "canonical-target-broken", detail: `The canonical ${O}/b redirects to ${O}/c.` });
  });

  // Proves: one redirect is fine; two is a chain; a 302 is reported as temporary.
  it("redirect rules", () => {
    const one = ok(`${O}/x`, { redirects: [{ url: `${O}/x`, status: 301 }], finalUrl: `${O}/y` });
    const two = ok(`${O}/x`, { redirects: [{ url: `${O}/x`, status: 301 }, { url: `${O}/x2`, status: 301 }], finalUrl: `${O}/y` });
    const temp = ok(`${O}/x`, { redirects: [{ url: `${O}/x`, status: 302 }], finalUrl: `${O}/y` });
    expect(ids(site({ linkStatus: new Map([[`${O}/x`, one]]) }))).toEqual([]);
    expect(ids(site({ linkStatus: new Map([[`${O}/x`, two]]) }))).toEqual(["redirect-chain"]);
    expect(ids(site({ linkStatus: new Map([[`${O}/x`, temp]]) }))).toEqual(["redirect-temporary"]);
  });

  // Proves: broken links list their source pages; links our guard blocked are NOT called broken.
  it("broken links, but not blocked ones", () => {
    const links = [{ from: `${O}/`, to: `${O}/gone` }, { from: `${O}/p`, to: `${O}/gone` }];
    const issues = runSiteChecks(site({ links, linkStatus: new Map([[`${O}/gone`, ok(`${O}/gone`, { status: 404 })]]) }));
    expect(issues[0]).toMatchObject({ id: "broken-link", detail: `${O}/gone returns 404. Linked from ${O}/, ${O}/p.` });
    const blocked = ok(`${O}/internal`, { status: null, error: "blocked" });
    expect(ids(site({ linkStatus: new Map([[`${O}/internal`, blocked]]) }))).toEqual([]);
  });

  // Proves (spec 21): EVERY page linking to a broken URL is named (it used to stop at 3),
  // so fixing the listed pages removes the broken link everywhere in one go.
  it("names every page that links to a broken URL", () => {
    const from = Array.from({ length: 7 }, (_, i) => `${O}/src${i}`);
    const links = from.map((f) => ({ from: f, to: `${O}/gone` }));
    const [issue] = runSiteChecks(site({ links, linkStatus: new Map([[`${O}/gone`, ok(`${O}/gone`, { status: 404 })]]) }));
    expect(issue.detail).toBe(`${O}/gone returns 404. Linked from ${from.join(", ")}.`);
  });

  // Proves: the HTTPS rules distinguish "no HTTPS" from "HTTP doesn't redirect", and
  // an unreachable http:// (null) is fine.
  it("HTTPS rules", () => {
    expect(ids(site({ https: { checked: true, finalProtocol: "http:", httpRedirectsToHttps: false } }))).toEqual(["https-missing"]);
    expect(ids(site({ https: { checked: true, finalProtocol: "https:", httpRedirectsToHttps: false } }))).toEqual(["https-no-redirect"]);
    expect(ids(site({ https: { checked: true, finalProtocol: "https:", httpRedirectsToHttps: null } }))).toEqual([]);
    expect(ids(site({ https: { checked: false, finalProtocol: "http:", httpRedirectsToHttps: null } }))).toEqual([]);
  });

  // Proves: robots/sitemap states map to the right issues.
  it("robots and sitemap", () => {
    expect(ids(site({ robotsStatus: "missing" }))).toEqual(["robots-missing"]);
    expect(ids(site({ robotsStatus: "unavailable" }))).toEqual(["robots-unavailable"]);
    expect(runSiteChecks(site({ sitemap: { found: false, urls: [], sources: [], problem: `${O}/sitemap.xml returned 404` } }))[0].detail).toBe(
      `No usable sitemap: ${O}/sitemap.xml returned 404.`,
    );
  });
});
