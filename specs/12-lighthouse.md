# Spec 12: Lighthouse 90+ and automated accessibility checks

## Goal
Performance, Accessibility, Best Practices and SEO all at 90 or above on the product's pages, with **real, dated** numbers, plus an automated WCAG check that also covers what Lighthouse can't see (both themes, open panels).

## Requirements
1. Run Lighthouse (mobile and desktop presets) on `/`, `/audit`, `/design-check` and a real report page, using a production build. Record the results in `docs/LIGHTHOUSE.md` with date, version, form factor and environment.
2. Any page below 90 in a category is either fixed or the reason is documented (when it's intentional).
3. axe-core e2e tests: every public page in light and dark has no WCAG 2.0/2.1 A/AA violations; the report page with all panels open; Design Check with results.
4. Production (Vercel) numbers are `[PLACEHOLDER]` until a real run on the deployed site.

## Acceptance criteria
- [ ] Recorded scores ≥ 90 everywhere, except documented intentional cases.
- [ ] The axe tests pass in CI.
