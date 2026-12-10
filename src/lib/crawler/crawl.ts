import * as cheerio from "cheerio";
import { safeFetch, SafeFetchError, type RedirectHop, type SafeFetchErrorCode, type SafeFetchOptions } from "@/lib/security/safe-fetch";
import { loadRobots, type Fetcher, type RobotsInfo } from "./robots";
import { isSameSite, normalizeUrl, resolveHref } from "./url";

export type CrawledPage = {
  url: string; // requested (normalised)
  finalUrl: string;
  depth: number;
  status: number | null;
  redirects: RedirectHop[];
  contentType: string;
  html: string; // "" unless the response was HTML
  xRobotsTag: string;
  /** Response headers (first value of each) and every Set-Cookie, for the security checks. */
  headers: Record<string, string>;
  setCookies: string[];
  error: SafeFetchErrorCode | null;
  errorReason: string | null;
  /** Set when this URL redirected to a page that was already crawled. Its HTML is dropped so checks don't count the page twice. */
  duplicateOf: string | null;
};

export type InternalLink = { from: string; to: string };

export type CrawlResult = {
  startUrl: string;
  siteOrigin: string;
  pages: CrawledPage[];
  links: InternalLink[];
  skipped: { url: string; reason: "robots" }[];
  /** Same-site pages found but not fetched because the page or time limit was reached (spec 21). */
  notCrawled: string[];
  /** robots.txt's verdict for a same-site URL (for other fetches like scripts). Not stored. */
  isAllowed: (url: string) => boolean;
  robots: Omit<RobotsInfo, "isAllowed">;
  stoppedReason: "complete" | "max_pages" | "deadline" | "robots_unavailable" | "start_failed";
};

export type ProgressEvent =
  | { phase: "crawl"; pages: number; maxPages: number; url: string }
  | { phase: "links"; done: number; total: number }
  | { phase: "rendering" }
  | { phase: "checks" }
  | { phase: "saving" };

export type CrawlOptions = {
  /** Called after each page is fetched (for live progress in the UI). */
  onProgress?: (event: ProgressEvent) => void;
  maxPages?: number;
  concurrency?: number;
  delayMs?: number;
  deadlineMs?: number;
  /** Defaults to safeFetch with these options. Tests inject a fixture-server fetcher. */
  fetcher?: Fetcher;
  fetchOptions?: SafeFetchOptions;
};

export const CRAWL_DEFAULTS = { maxPages: 30, concurrency: 3, delayMs: 200, deadlineMs: 60_000 } as const;

const isHtml = (contentType: string) => /^(text\/html|application\/xhtml\+xml)\b/i.test(contentType);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(url: string, depth: number, fetcher: Fetcher): Promise<CrawledPage> {
  try {
    const res = await fetcher(url);
    return {
      url,
      finalUrl: normalizeUrl(res.url),
      depth,
      status: res.status,
      redirects: res.redirects,
      contentType: res.contentType,
      html: isHtml(res.contentType) ? res.body : "",
      xRobotsTag: res.headers["x-robots-tag"] ?? "",
      headers: res.headers,
      setCookies: res.setCookies ?? [],
      error: null,
      errorReason: null,
      duplicateOf: null,
    };
  } catch (err) {
    if (!(err instanceof SafeFetchError)) throw err;
    return {
      url,
      finalUrl: url,
      depth,
      status: null,
      redirects: err.redirects,
      contentType: "",
      html: "",
      xRobotsTag: "",
      headers: {},
      setCookies: [],
      error: err.code,
      errorReason: err.reason,
      duplicateOf: null,
    };
  }
}

/** Internal links on a page: same-site, http(s), fragment removed, de-duplicated. */
export function extractLinks(html: string, pageUrl: string, siteHost: string): string[] {
  const $ = cheerio.load(html);
  const baseHref = $("base[href]").first().attr("href");
  const base = (baseHref && resolveHref(baseHref, pageUrl)) || pageUrl;
  const out = new Set<string>();
  $("a[href]").each((_, el) => {
    const resolved = resolveHref($(el).attr("href") ?? "", base);
    if (resolved && isSameSite(resolved, siteHost)) out.add(resolved);
  });
  return [...out];
}

export async function crawl(startUrl: string, options: CrawlOptions = {}): Promise<CrawlResult> {
  const opts = { ...CRAWL_DEFAULTS, ...options };
  const fetcher: Fetcher = opts.fetcher ?? ((u) => safeFetch(u, opts.fetchOptions));
  const deadline = Date.now() + opts.deadlineMs;
  const start = normalizeUrl(startUrl);

  // 1. Start page decides the site (after redirects).
  const first = await fetchPage(start, 0, fetcher);
  let fetched = 1;
  opts.onProgress?.({ phase: "crawl", pages: fetched, maxPages: opts.maxPages, url: first.finalUrl });
  const siteOrigin = new URL(first.finalUrl).origin;
  const siteHost = new URL(first.finalUrl).hostname;
  const pages: CrawledPage[] = [first];
  const links: InternalLink[] = [];
  const skipped: CrawlResult["skipped"] = [];
  const seen = new Set<string>([start, first.finalUrl]);

  const emptyRobots = { url: new URL("/robots.txt", siteOrigin).href, status: "missing" as const, httpStatus: null, sitemaps: [] };
  if (first.error) {
    return { startUrl: start, siteOrigin, pages, links, skipped, notCrawled: [], isAllowed: () => true, robots: emptyRobots, stoppedReason: "start_failed" };
  }

  // 2. robots.txt
  const robotsInfo = await loadRobots(siteOrigin, fetcher);
  const { isAllowed, ...robots } = robotsInfo;
  if (robots.status === "unavailable") {
    return { startUrl: start, siteOrigin, pages, links, skipped, notCrawled: [], isAllowed: () => false, robots, stoppedReason: "robots_unavailable" };
  }

  // 3. Breadth-first crawl with a small worker pool.
  const queue: { url: string; depth: number }[] = [];
  const enqueueLinksOf = (page: CrawledPage) => {
    if (!page.html) return;
    for (const to of extractLinks(page.html, page.finalUrl, siteHost)) {
      links.push({ from: page.finalUrl, to });
      if (seen.has(to)) continue;
      seen.add(to);
      if (!isAllowed(to)) skipped.push({ url: to, reason: "robots" });
      else queue.push({ url: to, depth: page.depth + 1 });
    }
  };
  enqueueLinksOf(first);

  let stoppedReason: CrawlResult["stoppedReason"] = "complete";
  let lastStart = 0;
  const worker = async () => {
    for (;;) {
      if (Date.now() >= deadline) {
        if (queue.length) stoppedReason = "deadline";
        return;
      }
      if (pages.length >= opts.maxPages) {
        if (queue.length) stoppedReason = "max_pages";
        return;
      }
      const next = queue.shift();
      if (!next) return;
      // Polite spacing between request starts, shared across workers.
      const wait = lastStart + opts.delayMs - Date.now();
      lastStart = Math.max(Date.now(), lastStart + opts.delayMs);
      if (wait > 0) await sleep(wait);
      const placeholder = pages.length; // reserve a slot so maxPages is never exceeded
      pages.push(null as unknown as CrawledPage);
      const page = await fetchPage(next.url, next.depth, fetcher);
      pages[placeholder] = page;
      opts.onProgress?.({ phase: "crawl", pages: ++fetched, maxPages: opts.maxPages, url: page.finalUrl });
      if (page.finalUrl !== page.url) {
        const already = pages.some((p, i) => i !== placeholder && p && !p.duplicateOf && p.finalUrl === page.finalUrl);
        if (already) {
          // Keep the record (its redirect chain matters) but not a second copy of the page.
          pages[placeholder] = { ...page, html: "", duplicateOf: page.finalUrl };
          continue;
        }
        seen.add(page.finalUrl);
      }
      enqueueLinksOf(page);
    }
  };

  // Workers can idle while others are still discovering links, so loop until quiet.
  while (queue.length && pages.length < opts.maxPages && Date.now() < deadline) {
    await Promise.all(Array.from({ length: opts.concurrency }, worker));
  }
  if (queue.length && stoppedReason === "complete") {
    stoppedReason = Date.now() >= deadline ? "deadline" : "max_pages";
  }

  return { startUrl: start, siteOrigin, pages, links, skipped, notCrawled: queue.map((q) => q.url), isAllowed, robots, stoppedReason };
}
