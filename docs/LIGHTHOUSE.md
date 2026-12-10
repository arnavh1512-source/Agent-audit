# Lighthouse results

All numbers below come from real runs. Nothing is estimated.

## Local production build: 2026-12-10

- Lighthouse **13.8.0**, headless Chromium, `next build && next start` on `127.0.0.1:3100`
- Mobile = Lighthouse default (simulated slow 4G, mid-tier phone); desktop = `--preset=desktop`
- Report page = a real report from auditing the site itself

| Page | Form factor | Performance | Accessibility | Best Practices | SEO |
|---|---|---|---|---|---|
| `/` | mobile | 99 | 100 | 100 | 100 |
| `/audit` | mobile | 98 | 100 | 100 | 100 |
| `/design-check` | mobile | 100 | 100 | 100 | 100 |
| `/report/<id>` | mobile | 99 | 100 | 100 | **63** |
| `/` | desktop | 100 | 100 | 100 | 100 |
| `/report/<id>` | desktop | 100 | 100 | 100 | **63** |

**Why the report page's SEO is 63, on purpose:** the only failing audit is `is-crawlable` ("Page is blocked from indexing"). Report pages are user-generated, so they're `noindex` and disallowed in robots.txt to keep them out of search results. Making them indexable to raise this number would be the wrong trade-off.

**What kept performance below 100 on mobile:** only Total Blocking Time (90–170 ms, score 0.93–0.99), from React hydration. Nothing else lost points.

These scores were measured before the redesign in PR #15. Re-run after big UI changes.

## Production (Vercel): 2026-12-10, after the redesign

- https://ai-crawler-seven.vercel.app, Lighthouse **13.8.0**, headless Chromium from a cloud container
- Report page = a real production report: Agent Audit auditing its own live site (score **100/100, zero issues**)

| Page | Mobile P / A / BP / SEO | Desktop P / A / BP / SEO |
|---|---|---|
| `/` | 98 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| `/audit` | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| `/design-check` | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| `/report/<id>` | **86** / 100 / 100 / 63 | 100 / 100 / 100 / 63 |

**Report page, mobile performance 86:** caused entirely by layout shift (CLS 0.245, score 0.51). The loading placeholder was smaller than the real summary card, so the content (and footer) jumped when the report streamed in. FCP 0.9 s, TBT 50 ms and server response 30 ms were all fine. **Fixed in PR #23** (a same-size placeholder and reserved screen height); a local run after the fix measured CLS 0 and performance 99.

**Re-run on production after PR #23 (2026-12-10):** a fresh live audit (Agent Audit auditing its own site: 100/100, zero issues), then Lighthouse 13.8.0 on that report page:

| Page | Mobile P / A / BP / SEO | Desktop P / A / BP / SEO |
|---|---|---|
| `/report/<id>` | **96** / 100 / 100 / 63 | 100 / 100 / 100 / 63 |

CLS is now **0** on both mobile and desktop (was 0.245). Mobile: FCP 0.9 s, LCP 2.1 s, TBT 180 ms; the remaining points are Total Blocking Time from React hydration, as on the other pages.

SEO 63 on report pages is intentional (`noindex`), as explained above.

## How to re-run

```bash
npm run build && npm run start -- -p 3100
npx lighthouse@13 http://127.0.0.1:3100/ --chrome-flags="--headless=new" --only-categories=performance,accessibility,best-practices,seo
```

## Accessibility beyond Lighthouse

`tests/e2e/a11y.spec.ts` runs axe-core (WCAG 2.0/2.1 A and AA) on every public page **in light and dark**, on a report with **all panels open** (Lighthouse only sees them closed), and on Design Check results. On its first run it found two real problems that Lighthouse scored 100 anyway (AI-MISTAKES #18, #19).
