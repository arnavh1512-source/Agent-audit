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
  metaRefresh: null,
  lang: "en",
  viewport: "width=device-width, initial-scale=1",
  security: { insecureResources: [], insecureFormActions: [], passwordOnHttp: false, secrets: [] },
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
  ...extra,
});
const ids = (s: SiteData) => runSiteChecks(s).map((i) => i.id);

describe("site checks", () => {
  // Proves: a healthy site produces no site-level issues (patient test).
  it("healthy site → no issues", () => {
    expect(ids(site())).toEqual([]);
  });

  // Proves: duplicates are case-insensitive and grouped (one issue per group, not per page).
  it("groups duplicate titles case-insensitively", () => {
    const pages = [page("/a", { title: "Same" }), page("/b", { title: "SAME" }), page("/c", { title: "same" }), page("/d")];
    const issues = runSiteChecks(site({ pages })).filter((i) => i.id === "title-duplicate");
    expect(issues).toHaveLength(1);
    expect(issues[0].detail).toBe(`3 pages share the title "Same": ${O}/a, ${O}/b, ${O}/c`);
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
