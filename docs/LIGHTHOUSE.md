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

## Production (Vercel)

[PLACEHOLDER: run Lighthouse on the deployed URL after deployment and record the date and scores here.]

## How to re-run

```bash
npm run build && npm run start -- -p 3100
npx lighthouse@13 http://127.0.0.1:3100/ --chrome-flags="--headless=new" --only-categories=performance,accessibility,best-practices,seo
```

## Accessibility beyond Lighthouse

`tests/e2e/a11y.spec.ts` runs axe-core (WCAG 2.0/2.1 A and AA) on every public page **in light and dark**, on a report with **all panels open** (Lighthouse only sees them closed), and on Design Check results. On its first run it found two real problems that Lighthouse scored 100 anyway (AI-MISTAKES #18, #19).
