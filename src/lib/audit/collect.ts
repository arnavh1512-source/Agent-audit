import * as cheerio from "cheerio";
import type { CrawlResult, CrawledPage, ProgressEvent } from "@/lib/crawler/crawl";
import type { Fetcher } from "@/lib/crawler/robots";
import { isSameSite, normalizeUrl } from "@/lib/crawler/url";
import { findSecrets, type SecretMatch } from "@/lib/checks/security";
import { safeFetch, SafeFetchError, type RedirectHop, type SafeFetchOptions } from "@/lib/security/safe-fetch";

/** What we know about a URL after fetching it (or reading it from the crawl). */
export type UrlStatus = {
  url: string;
  status: number | null;
  redirects: RedirectHop[];
  finalUrl: string;
  error: string | null;
};

export type SitemapInfo = { found: boolean; urls: string[]; sources: string[]; problem: string | null };
export type HttpsInfo = { checked: boolean; finalProtocol: string; httpRedirectsToHttps: boolean | null };

export type CollectedData = {
  linkStatus: Map<string, UrlStatus>;
  canonicalStatus: Map<string, UrlStatus>;
  linksNotChecked: number;
  sitemap: SitemapInfo;
  https: HttpsInfo;
  /** Secrets found in the site's own script files (spec 23): masked, never raw. */
  scriptSecrets: (SecretMatch & { script: string })[];
  scriptsScanned: number;
  scriptsNotScanned: number;
  /** Spec 25: the site's own images, sized with HEAD Content-Length; those left out by the limit. */
  imageSizes: { url: string; bytes: number; pages: string[] }[];
  imagesChecked: number;
  imagesNotChecked: number;
};

export type CollectOptions = {
  fetcher?: Fetcher;
  /** HEAD-capable fetcher for link checks; defaults to safeFetch with method HEAD. */
  headFetcher?: Fetcher;
  fetchOptions?: SafeFetchOptions;
  maxLinkChecks?: number;
  concurrency?: number;
  checkHttps?: boolean;
  maxScripts?: number;
  maxImages?: number;
  onProgress?: (event: ProgressEvent) => void;
};

export const COLLECT_DEFAULTS = { maxLinkChecks: 150, concurrency: 3, checkHttps: true, maxScripts: 20, maxImages: 30 } as const;

function fromPage(p: CrawledPage): UrlStatus {
  return { url: p.url, status: p.status, redirects: p.redirects, finalUrl: p.finalUrl, error: p.error };
}

async function statusOf(url: string, fetcher: Fetcher, headFetcher: Fetcher): Promise<UrlStatus> {
  const run = async (f: Fetcher) => {
    const res = await f(url);
    return { url, status: res.status, redirects: res.redirects, finalUrl: normalizeUrl(res.url), error: null };
  };
  try {
    const head = await run(headFetcher);
    // Some servers mishandle HEAD (405/501, or even 403/404 while GET works).
    // Confirm any failure with a real GET before a link is reported as broken.
    return head.status !== null && head.status >= 400 ? await run(fetcher) : head;
  } catch (err) {
    if (!(err instanceof SafeFetchError)) throw err;
    return { url, status: null, redirects: err.redirects, finalUrl: url, error: err.code };
  }
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
  }));
}

function locs(xml: string): { urls: string[]; childSitemaps: string[]; valid: boolean } {
  const $ = cheerio.load(xml, { xml: true });
  const valid = $("urlset").length > 0 || $("sitemapindex").length > 0;
  const text = (sel: string) => $(sel).map((_, el) => $(el).text().trim()).get().filter(Boolean);
  return { urls: text("urlset > url > loc"), childSitemaps: text("sitemapindex > sitemap > loc"), valid };
}

async function loadSitemap(crawl: CrawlResult, fetcher: Fetcher): Promise<SitemapInfo> {
  // Only the audited site's own sitemaps are fetched. A robots.txt or sitemap index naming
  // another host must not turn our server into a request relay to third parties.
  const siteHost = new URL(crawl.siteOrigin).hostname;
  const own = (u: string) => isSameSite(u, siteHost);
  const declared = crawl.robots.sitemaps.filter(own);
  const candidates = declared.length ? declared : [new URL("/sitemap.xml", crawl.siteOrigin).href];
  const urls = new Set<string>();
  const sources: string[] = [];
  let problem: string | null = null;
  const read = async (url: string, depth: number) => {
    try {
      const res = await fetcher(url);
      if (res.status !== 200) {
        problem = `${url} returned ${res.status}`;
        return;
      }
      const parsed = locs(res.body);
      if (!parsed.valid) {
        problem = `${url} is not a valid XML sitemap`;
        return;
      }
      sources.push(url);
      for (const u of parsed.urls) {
        try {
          urls.add(normalizeUrl(u));
        } catch {
          // ignore malformed <loc>
        }
      }
      if (depth === 0) for (const child of parsed.childSitemaps.filter(own).slice(0, 5)) await read(child, 1);
    } catch (err) {
      if (!(err instanceof SafeFetchError)) throw err;
      problem = `${url} could not be fetched (${err.code})`;
    }
  };
  for (const c of candidates.slice(0, 3)) await read(c, 0);
  return { found: sources.length > 0 && urls.size > 0, urls: [...urls], sources, problem: sources.length ? null : problem };
}

async function checkHttps(crawl: CrawlResult, fetcher: Fetcher): Promise<HttpsInfo> {
  const finalProtocol = new URL(crawl.siteOrigin).protocol;
  if (finalProtocol !== "https:") return { checked: true, finalProtocol, httpRedirectsToHttps: false };
  const httpUrl = crawl.siteOrigin.replace(/^https:/, "http:") + "/";
  try {
    const res = await fetcher(httpUrl);
    return { checked: true, finalProtocol, httpRedirectsToHttps: new URL(res.url).protocol === "https:" };
  } catch {
    // http:// not reachable at all (port 80 closed) is fine: nothing is served insecurely.
    return { checked: true, finalProtocol, httpRedirectsToHttps: null };
  }
}

export async function collect(crawl: CrawlResult, options: CollectOptions = {}): Promise<CollectedData> {
  const opts = { ...COLLECT_DEFAULTS, ...options };
  const fetcher: Fetcher = opts.fetcher ?? ((u) => safeFetch(u, opts.fetchOptions));
  const headFetcher: Fetcher = opts.headFetcher ?? ((u) => safeFetch(u, { ...opts.fetchOptions, method: "HEAD" }));

  const known = new Map<string, UrlStatus>();
  for (const p of crawl.pages) known.set(p.url, fromPage(p));
  const skippedByRobots = new Set(crawl.skipped.map((s) => s.url));

  // Internal link targets that weren't crawled, then canonical targets, share one budget.
  const linkTargets = [...new Set(crawl.links.map((l) => l.to))];
  const canonicalTargets = [
    ...new Set(
      crawl.pages.flatMap((p) => {
        if (!p.html) return [];
        const $ = cheerio.load(p.html);
        return $('link[rel~="canonical" i]').map((_, el) => {
          try {
            return normalizeUrl(new URL($(el).attr("href") ?? "", p.finalUrl).href);
          } catch {
            return null;
          }
        }).get().filter(Boolean) as string[];
      }),
    ),
  ];
  // Off-site canonical targets are reported (canonical-points-elsewhere) but never fetched:
  // a page naming a third-party URL must not make us send requests there.
  const siteHost = new URL(crawl.siteOrigin).hostname;
  const toCheck = [...new Set([...linkTargets, ...canonicalTargets])].filter(
    (u) => !known.has(u) && !skippedByRobots.has(u) && isSameSite(u, siteHost),
  );
  const budgeted = toCheck.slice(0, opts.maxLinkChecks);
  let done = 0;
  opts.onProgress?.({ phase: "links", done, total: budgeted.length });
  await pool(budgeted, opts.concurrency, async (u) => {
    known.set(u, await statusOf(u, fetcher, headFetcher));
    opts.onProgress?.({ phase: "links", done: ++done, total: budgeted.length });
  });

  const linkStatus = new Map<string, UrlStatus>();
  for (const u of linkTargets) {
    const s = known.get(u);
    if (s) linkStatus.set(u, s);
  }
  const canonicalStatus = new Map<string, UrlStatus>();
  for (const u of canonicalTargets) {
    const s = known.get(u);
    if (s) canonicalStatus.set(u, s);
  }

  // Spec 23: the site's OWN script files (same site, allowed by robots.txt), scanned for
  // leaked keys. Off-site scripts are never fetched (no requests to third parties).
  const scripts = [
    ...new Set(
      crawl.pages.flatMap((p) => {
        if (!p.html) return [];
        const $ = cheerio.load(p.html);
        return $("script[src]").map((_, el) => {
          try {
            return normalizeUrl(new URL($(el).attr("src") ?? "", p.finalUrl).href);
          } catch {
            return null;
          }
        }).get().filter(Boolean) as string[];
      }),
    ),
  ].filter((u) => isSameSite(u, siteHost) && crawl.isAllowed(u));
  const scriptsToScan = scripts.slice(0, opts.maxScripts);
  const scriptSecrets: CollectedData["scriptSecrets"] = [];
  await pool(scriptsToScan, opts.concurrency, async (u) => {
    try {
      const res = await fetcher(u);
      if (res.status >= 200 && res.status < 300) for (const s of findSecrets(res.body)) scriptSecrets.push({ ...s, script: u });
    } catch (err) {
      if (!(err instanceof SafeFetchError)) throw err;
    }
  });
  scriptSecrets.sort((a, b) => a.script.localeCompare(b.script) || a.kind.localeCompare(b.kind));

  // Spec 25: the site's OWN images (same site, allowed by robots.txt), sized with a HEAD request.
  // Off-site images (CDNs) are never requested. No image is downloaded.
  const imagePages = new Map<string, string[]>();
  for (const p of crawl.pages) {
    if (!p.html) continue;
    const $ = cheerio.load(p.html);
    $("img[src]").each((_, el) => {
      try {
        const u = normalizeUrl(new URL($(el).attr("src") ?? "", p.finalUrl).href);
        if (!/^https?:/.test(u) || !isSameSite(u, siteHost) || !crawl.isAllowed(u)) return;
        imagePages.set(u, [...new Set([...(imagePages.get(u) ?? []), p.finalUrl])]);
      } catch {
        // ignore malformed src
      }
    });
  }
  const images = [...imagePages.keys()];
  const imagesToCheck = images.slice(0, opts.maxImages);
  const imageSizes: CollectedData["imageSizes"] = [];
  await pool(imagesToCheck, opts.concurrency, async (u) => {
    try {
      const res = await headFetcher(u);
      const bytes = Number(res.headers["content-length"]);
      if (res.status >= 200 && res.status < 300 && Number.isFinite(bytes) && bytes > 0) imageSizes.push({ url: u, bytes, pages: imagePages.get(u)! });
    } catch (err) {
      if (!(err instanceof SafeFetchError)) throw err;
    }
  });
  imageSizes.sort((a, b) => a.url.localeCompare(b.url));

  return {
    linkStatus,
    canonicalStatus,
    scriptSecrets,
    scriptsScanned: scriptsToScan.length,
    scriptsNotScanned: scripts.length - scriptsToScan.length,
    imageSizes,
    imagesChecked: imagesToCheck.length,
    imagesNotChecked: images.length - imagesToCheck.length,
    linksNotChecked: toCheck.length - budgeted.length,
    sitemap: await loadSitemap(crawl, fetcher),
    https: opts.checkHttps ? await checkHttps(crawl, fetcher) : { checked: false, finalProtocol: new URL(crawl.siteOrigin).protocol, httpRedirectsToHttps: null },
  };
}
