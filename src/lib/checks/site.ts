import type { HttpsInfo, SitemapInfo, UrlStatus } from "@/lib/audit/collect";
import type { Issue, PageData, Severity } from "./types";

/** Everything the site checks need, already collected. Pure data: no network. */
export type SiteData = {
  siteOrigin: string;
  pages: PageData[]; // audited pages (HTML, 2xx, not duplicates)
  links: { from: string; to: string }[];
  linkStatus: Map<string, UrlStatus>;
  canonicalStatus: Map<string, UrlStatus>;
  linksNotChecked: number;
  robotsStatus: "ok" | "missing" | "unavailable";
  sitemap: SitemapInfo;
  https: HttpsInfo;
  /** Spec 25: whether every reachable page was crawled, and sitemap URLs robots.txt disallows. */
  crawl: { startUrl: string; complete: boolean; disallowed: string[] };
  /** Spec 25: sizes of the site's own images that were checked (HEAD Content-Length). */
  imageSizes: { url: string; bytes: number; pages: string[] }[];
};

export const MAX_IMAGE_BYTES = 500 * 1024;

const isOk = (s: UrlStatus) => s.error === null && s.status !== null && s.status >= 200 && s.status < 300;
/** Every URL, never cut short: a report must list everything to fix in one go (spec 21). */
const list = (urls: string[]) => urls.join(", ");

function duplicates(pages: PageData[], pick: (p: PageData) => string | null): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const p of pages) {
    const v = pick(p);
    if (!v) continue;
    const key = v.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), p.url]);
  }
  return [...groups.entries()].filter(([, urls]) => urls.length > 1).map(([, urls]) => [pick(pages.find((p) => p.url === urls[0])!)!, urls]);
}

export function runSiteChecks(site: SiteData): Issue[] {
  const issues: Issue[] = [];
  const add = (id: string, severity: Severity, url: string, detail: string) => issues.push({ id, severity, url, detail });
  const pageByUrl = new Map(site.pages.map((p) => [p.url, p]));

  // Duplicates: one issue per affected page, naming all the others, so every page to fix is listed.
  const others = (urls: string[], url: string) => urls.filter((u) => u !== url);
  const plural = (n: number) => `${n} other page${n === 1 ? "" : "s"}`;
  for (const [, urls] of duplicates(site.pages, (p) => p.title))
    for (const url of urls) {
      const o = others(urls, url);
      add("title-duplicate", "warning", url, `This page's title "${pageByUrl.get(url)!.title}" is also used by ${plural(o.length)}: ${list(o)}`);
    }
  for (const [, urls] of duplicates(site.pages, (p) => p.metaDescription))
    for (const url of urls) {
      const o = others(urls, url);
      add("meta-description-duplicate", "warning", url, `This page's meta description is also used by ${plural(o.length)}: ${list(o)}`);
    }

  // Canonical targets
  for (const p of site.pages) {
    if (p.canonicals.length !== 1 || p.canonicals[0] === p.url) continue;
    const target = site.canonicalStatus.get(p.canonicals[0]);
    if (target && (!isOk(target) || target.redirects.length > 0)) {
      const why = target.error ? `fails (${target.error})` : target.redirects.length ? `redirects to ${target.finalUrl}` : `returns ${target.status}`;
      add("canonical-target-broken", "critical", p.url, `The canonical ${p.canonicals[0]} ${why}.`);
    }
  }
  // Canonical loops among crawled pages: follow canonical → canonical until we repeat.
  const reported = new Set<string>();
  for (const start of site.pages) {
    const path = [start.url];
    let current = start;
    while (current.canonicals.length === 1 && current.canonicals[0] !== current.url) {
      const next = pageByUrl.get(current.canonicals[0]);
      if (!next) break;
      if (path.includes(next.url)) {
        const cycle = path.slice(path.indexOf(next.url));
        const key = [...cycle].sort().join(" ");
        if (!reported.has(key)) {
          reported.add(key);
          add("canonical-loop", "critical", cycle[0], `Canonicals point in a circle: ${[...cycle, cycle[0]].join(" → ")}`);
        }
        break;
      }
      path.push(next.url);
      current = next;
    }
  }

  // Redirects and broken links, per internal link target
  const sourcesOf = new Map<string, string[]>();
  for (const l of site.links) sourcesOf.set(l.to, [...new Set([...(sourcesOf.get(l.to) ?? []), l.from])]);
  for (const [url, s] of site.linkStatus) {
    const from = sourcesOf.get(url) ?? [];
    const linked = from.length ? ` Linked from ${list(from)}.` : "";
    if (s.error === "redirect_loop" || s.error === "too_many_redirects") {
      add("redirect-loop", "critical", url, `${url} never stops redirecting (${s.error === "redirect_loop" ? "loop" : "more than 5 redirects"}).${linked}`);
      continue;
    }
    if (s.redirects.length > 1)
      add("redirect-chain", "warning", url, `${url} takes ${s.redirects.length} redirects: ${[...s.redirects.map((h) => `${h.url} (${h.status})`), s.finalUrl].join(" → ")}.${linked}`);
    const temporary = s.redirects.filter((h) => h.status === 302 || h.status === 307);
    if (temporary.length) add("redirect-temporary", "info", url, `${url} uses a temporary ${temporary[0].status} redirect to reach ${s.finalUrl}.${linked}`);
    if (!isOk(s) && s.error !== "blocked") {
      const why = s.error ? `fails (${s.error})` : `returns ${s.status}`;
      add("broken-link", "critical", url, `${url} ${why}.${linked}`);
    }
  }
  if (site.linksNotChecked > 0)
    add("links-not-checked", "info", site.siteOrigin, `${site.linksNotChecked} internal links were not checked (limit 150 checks per audit).`);

  // Site files
  if (!site.sitemap.found)
    add("sitemap-missing", "warning", site.siteOrigin, site.sitemap.problem ? `No usable sitemap: ${site.sitemap.problem}.` : "No sitemap found in robots.txt or at /sitemap.xml.");
  if (site.robotsStatus === "missing") add("robots-missing", "info", site.siteOrigin, "The site has no robots.txt.");
  if (site.robotsStatus === "unavailable")
    add("robots-unavailable", "warning", site.siteOrigin, "robots.txt returned a server error, so crawlers (including Google) stop. Only the start page was audited.");

  // HTTPS
  if (site.https.checked && site.https.finalProtocol !== "https:")
    add("https-missing", "critical", site.siteOrigin, "The site is served over plain HTTP, not HTTPS.");
  else if (site.https.checked && site.https.httpRedirectsToHttps === false)
    add("https-no-redirect", "critical", site.siteOrigin, "The http:// version of the site doesn't redirect to https://.");

  // Orphan pages (spec 25): only claimed when every reachable page was crawled.
  if (site.crawl.complete && site.sitemap.found) {
    const reached = new Set<string>([site.crawl.startUrl, site.siteOrigin, `${site.siteOrigin}/`]);
    for (const l of site.links) {
      reached.add(l.to);
      const s = site.linkStatus.get(l.to);
      if (s) reached.add(s.finalUrl);
    }
    const disallowed = new Set(site.crawl.disallowed);
    const siteHost = new URL(site.siteOrigin).hostname;
    for (const url of site.sitemap.urls) {
      if (reached.has(url) || disallowed.has(url)) continue;
      try {
        if (new URL(url).hostname.replace(/^www\./, "") !== siteHost.replace(/^www\./, "")) continue;
      } catch {
        continue;
      }
      add("orphan-page", "info", url, `${url} is in the sitemap, but no page on the site links to it.`);
    }
  }

  // hreflang return links (spec 25): if A names B as an alternate, B must name A.
  for (const a of site.pages)
    for (const h of a.hreflang) {
      if (h.href === a.url) continue;
      const b = pageByUrl.get(h.href);
      if (b && !b.hreflang.some((x) => x.href === a.url))
        add("hreflang-no-return", "warning", b.url, `${a.url} lists this page as its "${h.lang}" version, but this page doesn't link back to ${a.url}.`);
    }

  // Large images (spec 25)
  for (const img of site.imageSizes)
    if (img.bytes > MAX_IMAGE_BYTES)
      add("img-too-large", "warning", img.url, `${img.url} is ${Math.round(img.bytes / 1024)} KB (aim for under ${MAX_IMAGE_BYTES / 1024} KB). Used on ${list(img.pages)}`);

  return issues;
}
