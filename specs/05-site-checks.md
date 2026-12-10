# Spec 05: Site checks and the audit pipeline

## Plain-English goal
Some mistakes only show up when you look at the whole site: two pages with the same title, links that lead nowhere, pages that bounce through several redirects, canonical tags that point in a circle, a missing sitemap, or a site that isn't on HTTPS. This milestone adds those checks, and joins crawl → page checks → site checks into one `runAudit(url)` call.

## Requirements
1. **Collect step** (`src/lib/audit/collect.ts`): the only part that makes extra network requests after the crawl. All requests go through `safeFetch`. It gathers:
   - **Link statuses**: every internal link target. Crawled targets reuse the crawl result. Others are checked with HEAD (falling back to GET on 405/501). At most **150** extra link checks, 3 at a time.
   - **Canonical targets**: status and redirect hops for each canonical URL that wasn't crawled (counts toward the same 150 cap).
   - **Sitemap**: the `Sitemap:` URLs from robots.txt, else `/sitemap.xml`. Reads `<loc>` entries. A sitemap index is followed one level deep (max 5 child sitemaps).
   - **HTTPS** (can be switched off for local tests): if the site's final URL is `http:`, it isn't served over HTTPS. If it's `https:`, the `http://` version must redirect to `https://`.
2. **Site checks** (`src/lib/checks/site.ts`) are pure functions of the collected data:

| id | Rule | Severity |
|---|---|---|
| `title-duplicate` | Same title on 2+ audited pages (one issue per group) | warning |
| `meta-description-duplicate` | Same description on 2+ audited pages | warning |
| `canonical-target-broken` | A canonical URL that returns 4xx/5xx, fails, or redirects | critical |
| `canonical-loop` | Following canonicals between crawled pages returns to the start (A→B→A) | critical |
| `redirect-chain` | Reaching an internal URL takes more than 1 redirect | warning |
| `redirect-loop` | An internal URL ends in a redirect loop or exceeds the hop limit | critical |
| `redirect-temporary` | An internal URL redirects with 302/307 | info |
| `broken-link` | An internal link target returns 4xx/5xx or fails (one issue per target, listing up to 3 source pages) | critical |
| `sitemap-missing` | No sitemap found, or it isn't valid XML with `<loc>` entries | warning |
| `robots-missing` | robots.txt returns 4xx | info |
| `robots-unavailable` | robots.txt returns 5xx or fails (the crawl stopped) | warning |
| `https-missing` | The site's final URL is `http:` | critical |
| `https-no-redirect` | `http://` doesn't redirect to `https://` | critical |
| `links-not-checked` | More internal links than the 150 cap (states how many were skipped) | info |

3. **Pipeline** (`src/lib/audit/run.ts`): `runAudit(url, options)` → `{ crawl, issues, pagesAudited }`. Page checks run on pages that are HTML, status 2xx, and not duplicates. A page that's listed in the sitemap counts like the homepage for `noindex` severity (critical).
4. Issues are sorted by severity (critical, warning, info), then by check id, then by URL, so reports are stable.

## Acceptance criteria
- [ ] Fixture site `faulty` produces **exactly** the expected site-level issues.
- [ ] Fixture site `clean` (crawled for real over HTTP) produces **zero** issues of any kind.
- [ ] The link-check cap holds, and the overflow is reported.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | `faulty` site → exact issue list (site and page issues) | The whole pipeline finds every planted fault, and nothing extra |
| T2 | `clean` site → `[]` | No false positives end to end (crawl + collect + both check layers) |
| T3 | Pure unit tests per site rule with hand-made data | Each rule's edge cases (e.g. canonical self-reference isn't a loop; 1 redirect isn't a chain) |
| T4 | Link cap 2 on a site with more uncrawled links | The cap holds, and `links-not-checked` reports the overflow |
| T5 | HTTPS rule with fake data: http final URL; https without redirect; https with redirect | HTTPS logic, without needing a real TLS server |
| T6 | Sitemap index → child sitemap | One-level index following |

## Out of scope
Scoring and fix prompts (milestone 6). Storage and API (milestone 7).
