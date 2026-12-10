# Spec 03: Crawler

## Plain-English goal
Starting from the URL the user typed, visit the site's pages one by one, following links, like a polite visitor. Stop at 30 pages, stay on the same site, obey the site's robots.txt, and keep a record of every page and every internal link for the checks.

## Requirements
1. `crawl(startUrl, options)` in `src/lib/crawler/crawl.ts`. **All requests go through `safeFetch`** (passed in as `fetcher`, so tests can use the fixture server).
2. **Start URL:** fetched first, following redirects. The **final** URL's host defines "the site". `example.com` and `www.example.com` count as the same site; any other subdomain does not.
3. **robots.txt** (`src/lib/crawler/robots.ts`), fetched once from the site root:
   - 200: obey its rules for `AgentAuditBot` (falling back to `*`); collect `Sitemap:` lines.
   - 4xx (including 404): no rules, so crawl everything (this matches Google's behaviour).
   - 5xx or network error: **stop**, crawling nothing beyond the start page (Google treats this as "disallow all"). The reason is recorded.
   - Disallowed URLs are not fetched. They're listed in `skipped` with reason `robots`.
4. **Links:** from each HTML page, take `<a href>`, resolve it against the page URL (respecting `<base href>`), keep only http(s), drop the `#fragment`, and keep same-site links only. Every `(from, to)` internal link is recorded, even ones not crawled, for the broken-link check. `rel="nofollow"` links are still recorded.
5. **Order and limits:** breadth-first (homepage, then the pages it links to, and so on). At most `maxPages` (default 30) fetched pages. At most `concurrency` (default 3) requests at a time, with `delayMs` (default 200) between starting requests. An overall `deadlineMs` (default 60 s): when it's reached, return what we have, with `stoppedReason: "deadline"`.
6. **Deduplication:** URLs are normalised (lower-case host, no fragment, no default port). A page is fetched once. A redirect to an already-seen URL isn't fetched again.
7. **Each page record:** requested URL, final URL, status, redirect hops, content type, HTML body (only for HTML), `x-robots-tag` header, depth, and an error code if the fetch failed (`blocked`, `timeout` …). A failed page is recorded, not thrown.
8. Non-HTML responses (PDFs, images) are recorded but not parsed for links.

## Acceptance criteria
- [ ] Crawls exactly the expected pages of the fixture site, in breadth-first order.
- [ ] Never fetches a robots-disallowed URL, and never leaves the site.
- [ ] Never has more than `concurrency` requests in flight (measured by the fixture server).
- [ ] Respects `maxPages` and `deadlineMs`.
- [ ] Returns the list of internal links, including links to pages that 404.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Fixture `basic`: exact list of crawled URLs, in BFS order | Link discovery, same-site filter, fragment dedupe and order all work together |
| T2 | External link and `sub.` subdomain in `basic` are not fetched | The crawler stays on the site |
| T3 | Fixture with `Disallow: /private` | Disallowed pages are skipped (server log proves they were never requested) |
| T4 | robots.txt 404 → crawl; robots.txt 500 → stop with reason | robots.txt status handling matches Google's rules |
| T5 | `maxPages: 2` | The cap holds exactly |
| T6 | Server records max in-flight requests ≤ 3 | The concurrency limit is real, not just configured |
| T7 | Start URL redirects to `/home` | The final URL is used as the base, and the hop is recorded |
| T8 | A link to a missing page appears in `links` and as a 404 page | Broken links are visible to the later checks |
| T9 | PDF link recorded, not parsed | Non-HTML is handled safely |
| T10 | Slow pages with a tiny deadline | Returns partial results with `stoppedReason: "deadline"` |

## Out of scope
The checks themselves (milestones 4–5); sitemap parsing (milestone 5); JavaScript rendering.
