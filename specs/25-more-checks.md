# Spec 25: More checks: orphan pages, language versions (hreflang), images

## Plain-English goal
Item 4 of the README's "What I'd build next". Two items on that list already exist (`html-lang-missing` in spec 13, `mixed-content` in spec 17). This adds the other three:

- **Orphan pages:** pages listed in the sitemap that no page on the site links to. Visitors can't reach them, and search engines treat them as unimportant. AI agents create these when they add a page but forget the menu link.
- **Language versions (hreflang):** sites in several languages tell Google which page is which language with `<link rel="alternate" hreflang="…">`. Agents often get the codes wrong (`en-UK` instead of `en-GB`, `en_US` with an underscore), use relative URLs, or forget the "return link" from the other language's page, and then Google ignores all of it.
- **Images:** images without `width` and `height` make the page jump while it loads (layout shift, a Core Web Vital), and very large image files make pages slow on phones.

## Requirements

### Orphan pages (site check)
1. `orphan-page` (info), one issue per orphan: a URL in the site's own sitemap that is on the same site, allowed by robots.txt, is not the start page, and **no crawled page links to**.
2. Only when the crawl was complete (no pages left out by the 30-page limit or the time budget). Otherwise a page we didn't crawl might link to it, so the check is skipped and nothing is claimed.
3. Detail: *"https://site/pricing is in the sitemap, but no page on the site links to it."*

### hreflang (page checks, plus one site check)
4. `parsePage` adds `hreflang: { lang: string; href: string }[]` from `<link rel="alternate" hreflang="…" href="…">` (href kept as written and resolved).
5. `hreflang-invalid` (warning), one issue per page listing every bad entry:
   - the code isn't a valid language (optionally with a script and a region), or `x-default`. Validated with the built-in `Intl` APIs, so `en_US` (underscore), `eng-US` (unknown language) and `en-UK` (not a region: the UK's code is GB) fail, while `en`, `en-GB`, `zh-Hant-TW`, `es-419` and `x-default` pass;
   - the href isn't an absolute URL (Google requires full URLs).
6. `hreflang-no-self` (warning): the page has hreflang links but none points to the page itself.
7. `hreflang-no-return` (warning, site check): page A lists page B as an alternate, B was crawled, and B doesn't list A. One issue per missing return link.

### Images
8. `img-dimensions-missing` (info), one issue per page listing every image (`src`) that has no `width` **or** no `height` attribute. Images that can't shift the layout are skipped: decorative/hidden ones (`alt=""`, `aria-hidden`, `role="presentation"`; decorative icons are usually sized by the stylesheet, which we can't read, as a real false alarm on AdjudoAI showed), and ones with both a width and a height (or an `aspect-ratio`) set in an inline `style`. Next.js `<Image>` sets both attributes, so correct Next.js pages pass.
9. `img-too-large` (warning), one issue per image file over **500 KB**, listing the pages that use it. Only the site's **own** images (same site, allowed by robots.txt) are checked, with a HEAD request through `safeFetch` reading `Content-Length` (no download). Off-site images (CDNs) are never requested (AI-MISTAKES #22). At most **30 images per audit**; images beyond that are counted in the coverage box (`imagesNotChecked`), never silently skipped (spec 21). An image without a `Content-Length` isn't reported.

### Fix prompts and docs
10. Catalog entries with complete targets (cascade rule): hreflang fixes must name "absolute URL", "return link" and "self" together; image fixes keep alt text; the orphan fix says to link it from a relevant page **or** remove it from the sitemap.
11. README: the "What it checks" table and the "What I'd build next" list are updated (item 4 done).

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Site fixture with a sitemap URL nobody links to → exactly one `orphan-page` for it; the start page and linked pages aren't reported | Orphans are found, linked pages aren't |
| T2 | Same site with the crawl cut short (maxPages smaller than the site) → no `orphan-page` | No claim when the crawl was incomplete |
| T3 | hreflang codes: `en_US`, `eng-US`, `en-UK`, relative href → one `hreflang-invalid` listing all four; `en`, `en-GB`, `zh-Hant-TW`, `es-419`, `x-default` with absolute hrefs → nothing | The validator is exact both ways |
| T4 | hreflang set without the page's own URL → `hreflang-no-self`; with it → nothing | Self reference rule |
| T5 | Site fixture: /en lists /fr, /fr doesn't list /en → one `hreflang-no-return` on /fr naming /en; adding the return link clears it | Return links are checked between crawled pages |
| T6 | Images: no width, no height, only width → listed; both attributes, inline width+height or aspect-ratio, aria-hidden, alt="" → not listed | Dimension rule and its exceptions |
| T7 | Fixture server: a 600 KB same-site image → `img-too-large` with the pages using it; a 100 KB one → nothing; an off-site image never contacted (request log) | Size check works and never contacts third parties |
| T8 | 35 same-site images → exactly 30 HEAD requests; coverage shows 5 not checked and incomplete | The limit is visible |
| T9 | Clean fixtures stay at zero issues; the faulty site lists its new planted faults; faulty-fixed still scores 100 | Both directions, and one round of fixes is enough |
| T10 | Break it (manual, in the PR): remove the "crawl complete" condition → T2 goes red | T2 can fail |

## Out of scope
- Image format advice (WebP/AVIF), `srcset`/responsive images, lazy loading.
- Downloading images to measure their pixel size.
- hreflang in sitemaps or HTTP headers (only `<link>` tags in the HTML).
- Orphans found any other way than the sitemap (we can't know about pages nothing mentions).
