# Spec 04: Page checks

## Plain-English goal
For each crawled page, look at its HTML and list the mistakes AI coding agents commonly make: missing or badly sized titles and descriptions, a "hide me from Google" tag left on by accident, wrong canonical tags, missing headings, missing social-share tags, broken structured data, and images without alt text.

## Requirements
1. `parsePage(html, url)` in `src/lib/checks/parse.ts` turns HTML into plain data (`PageData`). **Checks never touch HTML or the network**: they are pure functions of `PageData` (AGENTS.md rule).
2. `runPageChecks(page, ctx)` in `src/lib/checks/page.ts` returns `Issue[]`. `ctx` = `{ isHomepage, xRobotsTag }`.
3. Every issue = `{ id, severity, url, detail }`. `detail` is a short, human-readable sentence that includes the actual value found (for example, the title text and its length).
4. Rules (cross-checked with claude-seo v2.7.1, see PLAN.md §5). Lengths are counted in characters after trimming and collapsing whitespace:

| id | Rule | Severity |
|---|---|---|
| `title-missing` | No `<title>`, or it's empty | critical |
| `title-too-long` | > 60 characters | warning |
| `title-too-short` | < 30 characters | info |
| `meta-description-missing` | No `<meta name="description">`, or it's empty | warning |
| `meta-description-too-long` | > 160 characters | info |
| `meta-description-too-short` | < 120 characters | info |
| `noindex` | `noindex` in `<meta name="robots">`, `<meta name="googlebot">` or the `X-Robots-Tag` header | critical on the homepage, otherwise warning |
| `canonical-missing` | No `<link rel="canonical">` | warning |
| `canonical-multiple` | More than one canonical, with different targets | critical |
| `canonical-points-elsewhere` | The canonical (resolved) ≠ the page's own final URL | info if same site, warning if another site |
| `canonical-noindex-conflict` | `noindex` **and** a canonical pointing elsewhere | warning |
| `h1-missing` | No `<h1>` | warning |
| `h1-multiple` | More than one `<h1>` | info |
| `og-image-missing` | No `og:image` | warning |
| `og-incomplete` | Missing any of `og:title`, `og:description`, `og:url` (all listed in one issue) | info |
| `og-url-mismatch` | `og:url` ≠ canonical (when both exist) | info |
| `jsonld-missing` | No JSON-LD at all (**homepage only**) | info |
| `jsonld-invalid` | A JSON-LD block that `JSON.parse` rejects | critical |
| `jsonld-incomplete` | A node missing `@type`, or a top-level block missing `@context` | warning |
| `img-alt-missing` | `<img>` with no `alt` attribute (`alt=""`, `role="presentation"` and `aria-hidden="true"` are fine). One issue per page, with the count and the first 5 sources | warning |
| `img-alt-filename` | `alt` that is a filename (`IMG_2041.jpg`) or a filler word (image, photo, picture, img, graphic, untitled) | info |
| `meta-refresh` | `<meta http-equiv="refresh">` | info |

5. Duplicate titles and descriptions across pages are **site checks** (milestone 5), not page checks.

## Acceptance criteria
- [ ] `tests/fixtures/pages/broken.html` produces **exactly** the expected issue list.
- [ ] `tests/fixtures/pages/clean.html` produces **zero** issues.
- [ ] Each rule has a focused test, including its edge case (for example, `alt=""` is not flagged).

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | broken.html → exact issue list | All rules fire together, with no extra issues |
| T2 | clean.html → `[]` | No false positives on a correct page |
| T3 | Title boundaries: 30 and 60 characters pass; 29 and 61 fail; whitespace collapsed | Length rules use the stated limits |
| T4 | noindex via meta, googlebot meta and header; severity on homepage vs. other pages | All three sources are detected; severity depends on context |
| T5 | Canonical: relative, self, other page, other site, duplicates of the same URL | Resolution and comparison are correct; identical duplicates don't count as "multiple" |
| T6 | JSON-LD: invalid, missing `@context`, `@graph` nodes, arrays | Validity rules work for every shape |
| T7 | Images: no alt, `alt=""`, decorative roles, filename alt | Decorative images aren't flagged; filenames are |

## Out of scope
Cross-page checks (duplicates, broken links, redirects, sitemap: milestone 5). Scoring and fix prompts (milestone 6).
