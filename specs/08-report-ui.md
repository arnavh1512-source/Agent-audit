# Spec 08: Audit form, report page and end-to-end tests

> Written after the code, by mistake (see AI-MISTAKES #12). The acceptance criteria were checked against the finished work, not used to guide it.

## Plain-English goal
Give people a page to type their site's address, and a report page that shows the score, the problems grouped by severity, a plain explanation of each, and a "Copy prompt" button for the fix. The report has its own link that can be shared.

## Requirements
1. **`/audit`**: a labelled text input (accepts `yoursite.com`), a submit button, a pending message ("usually 10–60 seconds"), and an error box announced to screen readers. Success navigates to `/report/<id>`.
2. **`/report/[id]`**: loaded per request inside `<Suspense>` (Cache Components rule):
   - summary: host, pages audited, date, start URL, **score with a text label** (Good / Needs work / Poor), so colour isn't the only signal; counts per severity; notes when the crawl stopped early or robots.txt skipped pages.
   - share: the report path, plus a Copy link button.
   - "How the score works", using the real penalty numbers from `score.ts`.
   - groups critical → warning → info; each problem type is a `<details>` with title, occurrence count, explanation, the affected URLs and details (first 50), and the fix prompt in a `<pre>` with a Copy prompt button.
   - **Scraped text is rendered as text only** (React escaping, no `dangerouslySetInnerHTML`).
   - `robots: noindex` (reports are user-generated).
3. Unknown or expired ids show the not-found page (with noindex).
4. A site header (links to Audit and Design check, plus the theme toggle), a footer (link to `/bot`), and a skip-to-content link.
5. **End-to-end tests** run against a production build, with local fixture websites served on fixed ports and the test-only loopback flag (ignored on Vercel).

## Acceptance criteria
- [x] Auditing the `faulty` fixture in a real browser shows the planted broken link, its explanation and its fix prompt, and the share link reloads the same score.
- [x] A private address entered in the form shows the SSRF reason, and the page doesn't navigate.
- [x] A hostile page title (`<img onerror>`, `<script>`) appears as text in the report, and no script runs.
- [x] An unknown report id shows the not-found page with noindex.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | audit a faulty site and read the report | The full product works end to end in a browser |
| T2 | refuses a private network address | The SSRF guard is wired into the real API |
| T3 | renders scraped text safely | XSS protection on the report page (deliberately broken once to confirm) |
| T4 | unknown report shows not found | Friendly 404 content plus noindex |

## Out of scope
Landing page content and SEO (milestone 10). Lighthouse tuning (milestone 12).
