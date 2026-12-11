import { parsePage } from "@/lib/checks/parse";
import { runPageChecks } from "@/lib/checks/page";
import { scriptSecretIssues, securityHeaderIssues, securityPageIssues } from "@/lib/checks/security";
import { runSiteChecks } from "@/lib/checks/site";
import type { Issue, PageData } from "@/lib/checks/types";
import { crawl, CRAWL_DEFAULTS, extractLinks, type CrawledPage, type CrawlOptions, type CrawlResult } from "@/lib/crawler/crawl";
import { normalizeUrl } from "@/lib/crawler/url";
import { RENDER_DEFAULTS, RenderUnavailableError, type Renderer } from "@/lib/render/types";
import { safeFetch, USER_AGENT } from "@/lib/security/safe-fetch";
import type { Coverage } from "@/lib/report/build";
import { collect, type CollectOptions } from "./collect";

export type AuditResult = {
  crawl: CrawlResult;
  issues: Issue[];
  pagesAudited: number;
  coverage: Coverage;
};

const ORDER = { critical: 0, warning: 1, info: 2 } as const;

export function sortIssues(issues: Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) => ORDER[a.severity] - ORDER[b.severity] || a.id.localeCompare(b.id) || a.url.localeCompare(b.url),
  );
}

export async function runAudit(url: string, options: { crawl?: CrawlOptions; collect?: CollectOptions; render?: Renderer } = {}): Promise<AuditResult> {
  const htmlCrawl = await crawl(url, options.crawl);
  // Spec 22: a site whose HTML links nowhere is probably built in the browser. If a renderer
  // is available, audit what a visitor's browser shows instead; otherwise say so (fail safe).
  let result = htmlCrawl;
  let rendering: { state: "not-needed" | "used" | "unavailable"; note?: string } = { state: "not-needed" };
  if (looksClientRendered(htmlCrawl)) {
    if (!options.render) rendering = { state: "unavailable", note: "browser rendering isn't available on this server" };
    else {
      try {
        options.crawl?.onProgress?.({ phase: "rendering" });
        result = await renderedCrawl(htmlCrawl, options.render, options.crawl);
        rendering = { state: "used" };
      } catch (err) {
        if (!(err instanceof RenderUnavailableError)) console.error("rendering failed", err);
        rendering = { state: "unavailable", note: err instanceof RenderUnavailableError ? err.reason : "browser rendering failed" };
      }
    }
  }
  // If the start page itself failed, there's nothing to audit. Don't produce
  // misleading "missing sitemap / robots" issues for a site we never reached.
  const maxPages = options.crawl?.maxPages ?? CRAWL_DEFAULTS.maxPages;
  if (result.stoppedReason === "start_failed") return { crawl: result, issues: [], pagesAudited: 0, coverage: coverageOf(result, 0, 0, maxPages, 0, 0, rendering) };
  const data = await collect(result, {
    fetcher: options.crawl?.fetcher,
    fetchOptions: options.crawl?.fetchOptions,
    onProgress: options.crawl?.onProgress,
    ...options.collect,
  });
  options.crawl?.onProgress?.({ phase: "checks" });

  const sitemapUrls = new Set(data.sitemap.urls);
  const homepage = result.pages[0]?.finalUrl;
  const audited = result.pages.filter((p) => p.html && p.status !== null && p.status >= 200 && p.status < 300 && !p.duplicateOf);
  const pages: PageData[] = [];
  const issues: Issue[] = [];
  for (const p of audited) {
    const page = parsePage(p.html, p.finalUrl);
    pages.push(page);
    issues.push(...runPageChecks(page, { isHomepage: p.finalUrl === homepage, inSitemap: sitemapUrls.has(p.finalUrl), xRobotsTag: p.xRobotsTag }));
    issues.push(...securityPageIssues(page));
  }
  // Header checks run once, on the start page (spec 17).
  const start = result.pages[0];
  if (start) issues.push(...securityHeaderIssues({ url: start.finalUrl, headers: start.headers, setCookies: start.setCookies }));
  issues.push(...scriptSecretIssues(data.scriptSecrets));
  issues.push(
    ...runSiteChecks({
      siteOrigin: result.siteOrigin,
      pages,
      links: result.links,
      linkStatus: data.linkStatus,
      canonicalStatus: data.canonicalStatus,
      linksNotChecked: data.linksNotChecked,
      robotsStatus: result.robots.status,
      sitemap: data.sitemap,
      https: data.https,
      crawl: {
        startUrl: start?.finalUrl ?? result.startUrl,
        // Orphan pages (spec 25) are only claimed when every reachable page was crawled.
        complete: result.stoppedReason === "complete" && result.notCrawled.length === 0 && !(rendering.state !== "used" && looksClientRendered(result)),
        disallowed: data.sitemap.urls.filter((u) => !result.isAllowed(u)),
      },
      imageSizes: data.imageSizes,
    }),
  );
  return { crawl: result, issues: sortIssues(issues), pagesAudited: audited.length, coverage: coverageOf(result, audited.length, data.linksNotChecked, maxPages, data.scriptsScanned, data.scriptsNotScanned, rendering, data) };
}

/** What this audit could and couldn't see (spec 21). */
/** Only the start page was fetched and its HTML links nowhere on the site. */
function looksClientRendered(result: CrawlResult): boolean {
  const start = result.pages[0];
  return result.stoppedReason === "complete" && result.pages.length === 1 && !!start?.html && result.links.every((l) => l.from !== start.finalUrl);
}

/** Renders the site in an isolated browser and turns the rendered pages into a crawl result. */
async function renderedCrawl(htmlCrawl: CrawlResult, render: Renderer, crawlOpts?: CrawlOptions): Promise<CrawlResult> {
  const start = htmlCrawl.pages[0];
  let robotsTxt: string | null = null;
  if (htmlCrawl.robots.status === "ok") {
    const fetcher = crawlOpts?.fetcher ?? ((u: string) => safeFetch(u, crawlOpts?.fetchOptions));
    robotsTxt = (await fetcher(htmlCrawl.robots.url).catch(() => null))?.body ?? null;
  }
  const out = await render({ ...RENDER_DEFAULTS, startUrl: start.finalUrl, robotsTxt, userAgent: USER_AGENT });
  const siteHost = new URL(htmlCrawl.siteOrigin).hostname;
  const pages: CrawledPage[] = out.pages.map((p, i) => ({
    url: normalizeUrl(p.url),
    finalUrl: normalizeUrl(p.finalUrl),
    depth: i === 0 ? 0 : 1,
    status: p.status,
    redirects: [],
    contentType: "text/html",
    html: p.html,
    // Response headers and cookies come from the real HTTP fetch of the start page.
    xRobotsTag: i === 0 ? start.xRobotsTag : "",
    headers: i === 0 ? start.headers : {},
    setCookies: i === 0 ? start.setCookies : [],
    error: null,
    errorReason: null,
    duplicateOf: null,
  }));
  if (pages.length === 0 || !pages[0].html) throw new RenderUnavailableError("the browser couldn't load the start page");
  const links = pages.flatMap((p) => (p.html ? extractLinks(p.html, p.finalUrl, siteHost).map((to) => ({ from: p.finalUrl, to })) : []));
  return { ...htmlCrawl, pages, links, notCrawled: out.notRendered.map(normalizeUrl), stoppedReason: out.notRendered.length ? "max_pages" : "complete" };
}

function coverageOf(
  result: CrawlResult,
  pagesAudited: number,
  linksNotChecked: number,
  maxPages: number,
  scriptsScanned: number,
  scriptsNotScanned: number,
  rendering: { state: "not-needed" | "used" | "unavailable"; note?: string } = { state: "not-needed" },
  images: { imagesChecked: number; imagesNotChecked: number } = { imagesChecked: 0, imagesNotChecked: 0 },
): Coverage {
  const likelyClientRendered = rendering.state !== "used" && pagesAudited === 1 && looksClientRendered(result);
  return {
    pagesAudited,
    maxPages,
    notCrawled: result.notCrawled,
    skippedByRobots: result.skipped.map((s) => s.url),
    linksNotChecked,
    scriptsScanned,
    scriptsNotScanned,
    imagesChecked: images.imagesChecked,
    imagesNotChecked: images.imagesNotChecked,
    rendering: rendering.state,
    ...(rendering.note ? { renderingNote: rendering.note } : {}),
    likelyClientRendered,
    complete: result.stoppedReason === "complete" && result.notCrawled.length === 0 && linksNotChecked === 0 && scriptsNotScanned === 0 && images.imagesNotChecked === 0 && !likelyClientRendered,
  };
}
