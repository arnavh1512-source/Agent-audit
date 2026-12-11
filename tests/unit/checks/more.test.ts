import { describe, expect, it } from "vitest";
import { parsePage } from "@/lib/checks/parse";
import { runPageChecks } from "@/lib/checks/page";
import { runSiteChecks, type SiteData } from "@/lib/checks/site";
import type { PageData } from "@/lib/checks/types";

const ctx = { isHomepage: false, xRobotsTag: "" };
const NEW = new Set(["hreflang-invalid", "hreflang-no-self", "img-dimensions-missing"]);
const html = (head: string, body = "") => `<!doctype html><html lang="en"><head>${head}</head><body><h1>x</h1>${body}</body></html>`;
const pageIssues = (h: string, url = "https://s.test/en") => runPageChecks(parsePage(h, url), ctx).filter((i) => NEW.has(i.id));
const alt = (lang: string, href: string) => `<link rel="alternate" hreflang="${lang}" href="${href}">`;

describe("hreflang page checks (spec 25)", () => {
  // Proves (T3): every kind of bad entry is listed in one issue, with the correct code suggested
  // where the browser's own locale data knows it.
  it("lists every invalid code and relative URL", () => {
    const h = html([alt("en", "https://s.test/en"), alt("en_US", "https://s.test/us"), alt("eng-US", "https://s.test/us2"), alt("en-UK", "https://s.test/uk"), alt("fr", "/fr"), alt("xx", "https://s.test/xx")].join(""));
    expect(pageIssues(h).map((i) => [i.id, i.detail])).toEqual([
      ["hreflang-invalid", 'Invalid hreflang entries: "en_US" (use a hyphen: "en-US"); "eng-US" (use "en-US"); "en-UK" (use "en-GB"); "xx" (not a known language); "fr" → /fr (use an absolute URL)'],
    ]);
  });

  // Proves (T3, other direction): valid codes with absolute URLs, including script and
  // numeric region subtags and x-default, produce nothing.
  it("accepts valid codes", () => {
    const h = html(["en", "en-GB", "zh-Hant-TW", "es-419", "pt-br", "x-default"].map((l, i) => alt(l, i === 0 ? "https://s.test/en" : `https://s.test/${i}`)).join(""));
    expect(pageIssues(h)).toEqual([]);
  });

  // Proves (T4): a page with hreflang links must include itself.
  it("needs a self reference", () => {
    expect(pageIssues(html(alt("fr", "https://s.test/fr"))).map((i) => i.id)).toEqual(["hreflang-no-self"]);
    expect(pageIssues(html(alt("fr", "https://s.test/fr") + alt("en", "https://s.test/en")))).toEqual([]);
    expect(pageIssues(html(""))).toEqual([]); // no hreflang at all: nothing to check
  });
});

describe("image dimension check (spec 25)", () => {
  // Proves (T6): images that can shift the layout are listed; sized, styled and hidden ones aren't.
  it("lists images without width and height", () => {
    const body = [
      '<img src="/a.jpg" alt="a">',
      '<img src="/b.jpg" alt="b" width="100">',
      '<img src="/c.jpg" alt="c" width="100" height="80">',
      '<img src="/d.jpg" alt="d" style="width: 100px; height: 80px">',
      '<img src="/e.jpg" alt="e" style="aspect-ratio: 4 / 3; width: 100%">',
      '<img src="/f.jpg" alt="" aria-hidden="true">',
      '<img src="/g.jpg" alt="" role="presentation">',
      '<img src="/h.svg" alt="">', // decorative icon, usually sized by the stylesheet
    ].join("");
    expect(pageIssues(html("", body)).map((i) => [i.id, i.detail])).toEqual([
      ["img-dimensions-missing", "2 images have no width and height attributes: /a.jpg, /b.jpg"],
    ]);
  });
});

const O = "https://s.test";
const page = (path: string, extra: Partial<PageData> = {}): PageData => ({
  ...parsePage(html(""), `${O}${path}`),
  ...extra,
});
const site = (extra: Partial<SiteData> = {}): SiteData => ({
  siteOrigin: O,
  pages: [page("/"), page("/a")],
  links: [{ from: `${O}/`, to: `${O}/a` }],
  linkStatus: new Map(),
  canonicalStatus: new Map(),
  linksNotChecked: 0,
  robotsStatus: "ok",
  sitemap: { found: true, urls: [`${O}/`, `${O}/a`, `${O}/lost`], sources: [`${O}/sitemap.xml`], problem: null },
  https: { checked: true, finalProtocol: "https:", httpRedirectsToHttps: true },
  crawl: { startUrl: `${O}/`, complete: true, disallowed: [] },
  imageSizes: [],
  ...extra,
});
const siteIds = (s: SiteData, only: string[]) => runSiteChecks(s).filter((i) => only.includes(i.id)).map((i) => [i.id, i.url, i.detail]);

describe("orphan pages (spec 25)", () => {
  // Proves (T1): a sitemap URL nothing links to is reported; linked pages and the start page aren't.
  it("reports sitemap URLs nothing links to", () => {
    expect(siteIds(site(), ["orphan-page"])).toEqual([["orphan-page", `${O}/lost`, `${O}/lost is in the sitemap, but no page on the site links to it.`]]);
  });

  // Proves (T2): no claim when the crawl was cut short (an uncrawled page might link to it),
  // for URLs robots.txt disallows, or for a link that reaches the URL through a redirect.
  it("stays quiet when it can't be sure", () => {
    expect(siteIds(site({ crawl: { startUrl: `${O}/`, complete: false, disallowed: [] } }), ["orphan-page"])).toEqual([]);
    expect(siteIds(site({ crawl: { startUrl: `${O}/`, complete: true, disallowed: [`${O}/lost`] } }), ["orphan-page"])).toEqual([]);
    const redirected = new Map([[`${O}/old`, { url: `${O}/old`, status: 301, redirects: [], finalUrl: `${O}/lost`, error: null }]]);
    expect(siteIds(site({ links: [{ from: `${O}/`, to: `${O}/a` }, { from: `${O}/a`, to: `${O}/old` }], linkStatus: redirected }), ["orphan-page"])).toEqual([]);
  });
});

describe("hreflang return links (spec 25)", () => {
  const withAlts = (path: string, alts: [string, string][]) => page(path, { hreflang: alts.map(([lang, p]) => ({ lang, href: `${O}${p}`, absolute: true })) });
  // Proves (T5): B must link back to A when A lists B; adding the return link clears it.
  it("reports a missing return link", () => {
    const en = withAlts("/en", [["en", "/en"], ["fr", "/fr"]]);
    const frMissing = withAlts("/fr", [["fr", "/fr"]]);
    expect(siteIds(site({ pages: [en, frMissing] }), ["hreflang-no-return"])).toEqual([
      ["hreflang-no-return", `${O}/fr`, `${O}/en lists this page as its "fr" version, but this page doesn't link back to ${O}/en.`],
    ]);
    const frOk = withAlts("/fr", [["fr", "/fr"], ["en", "/en"]]);
    expect(siteIds(site({ pages: [en, frOk] }), ["hreflang-no-return"])).toEqual([]);
  });
});

describe("large images (spec 25)", () => {
  // Proves (T7, unit part): only files over 500 KB are reported, each naming every page that uses it.
  it("reports images over 500 KB", () => {
    const imageSizes = [
      { url: `${O}/big.png`, bytes: 600_000, pages: [`${O}/`, `${O}/a`] },
      { url: `${O}/ok.png`, bytes: 500_000, pages: [`${O}/`] },
    ];
    expect(siteIds(site({ imageSizes }), ["img-too-large"])).toEqual([
      ["img-too-large", `${O}/big.png`, `${O}/big.png is 586 KB (aim for under 500 KB). Used on ${O}/, ${O}/a`],
    ]);
  });
});
