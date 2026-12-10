import { parsePage } from "@/lib/checks/parse";
import { runPageChecks } from "@/lib/checks/page";
import { scriptSecretIssues, securityHeaderIssues, securityPageIssues } from "@/lib/checks/security";
import { runSiteChecks } from "@/lib/checks/site";
import type { Issue, PageData } from "@/lib/checks/types";
import { crawl, CRAWL_DEFAULTS, type CrawlOptions, type CrawlResult } from "@/lib/crawler/crawl";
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

export async function runAudit(url: string, options: { crawl?: CrawlOptions; collect?: CollectOptions } = {}): Promise<AuditResult> {
  const result = await crawl(url, options.crawl);
  // If the start page itself failed, there's nothing to audit. Don't produce
  // misleading "missing sitemap / robots" issues for a site we never reached.
  const maxPages = options.crawl?.maxPages ?? CRAWL_DEFAULTS.maxPages;
  if (result.stoppedReason === "start_failed") return { crawl: result, issues: [], pagesAudited: 0, coverage: coverageOf(result, 0, 0, maxPages, 0, 0) };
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
    }),
  );
  return { crawl: result, issues: sortIssues(issues), pagesAudited: audited.length, coverage: coverageOf(result, audited.length, data.linksNotChecked, maxPages, data.scriptsScanned, data.scriptsNotScanned) };
}

/** What this audit could and couldn't see (spec 21). */
function coverageOf(result: CrawlResult, pagesAudited: number, linksNotChecked: number, maxPages: number, scriptsScanned: number, scriptsNotScanned: number): Coverage {
  const start = result.pages[0]?.finalUrl;
  const linksFromStart = result.links.filter((l) => l.from === start).length;
  const likelyClientRendered = result.stoppedReason === "complete" && pagesAudited === 1 && linksFromStart === 0;
  return {
    pagesAudited,
    maxPages,
    notCrawled: result.notCrawled,
    skippedByRobots: result.skipped.map((s) => s.url),
    linksNotChecked,
    scriptsScanned,
    scriptsNotScanned,
    likelyClientRendered,
    complete: result.stoppedReason === "complete" && result.notCrawled.length === 0 && linksNotChecked === 0 && scriptsNotScanned === 0 && !likelyClientRendered,
  };
}
