# Real-site audits

Agent Audit run on Arnav's own live websites (all deployed on Vercel). These are real runs, not estimates.

## Before fixes: 2026-12-10

- Code: `main` at commit `d811295` (46 checks, including the security checks from spec 17).
- Run with the real pipeline (`runAudit`: crawl, link and HTTPS checks, page, site and security checks) from a cloud container. Scores use the published formula (README, "How the score works").

| Site | Pages audited | Score | Critical | Warnings | Info |
|---|---|---|---|---|---|
| [AdjudoAI](https://adjudoai-five.vercel.app/) | 11 | **69** | 0 | 13 | 18 |
| [Bib Finder](https://bib-finder.vercel.app/) | 1 | **76** | 0 | 4 | 4 |
| [Second Skool (tuition management)](https://tution-management-taupe.vercel.app/) | 1 | **87** | 0 | 2 | 3 |
| [Scram](https://scram-kappa.vercel.app/) | 1 | **61** | 0 | 7 | 4 |
| [Smash Board](https://smash-board.vercel.app/) | 1 | **85** | 0 | 3 | 0 |

Four sites show **1 page audited**: most likely their links aren't in the HTML the server sends (pages built in the browser with JavaScript), which is a known limit (README, "Limits").

Issues found (check id, and how many times):
- **AdjudoAI:** `canonical-points-elsewhere` ×11, `clickjacking-unprotected`, `csp-missing`, `meta-description-too-long`, `meta-description-too-short` ×3, `nosniff-missing`, `og-url-mismatch` ×10, `title-too-short` ×3
- **Bib Finder:** `canonical-missing`, `meta-description-missing`, `og-image-missing`, `sitemap-missing`, `jsonld-missing`, `og-incomplete`, `robots-missing`, `title-too-short`
- **Second Skool (tuition management):** `canonical-missing`, `h1-missing`, `jsonld-missing`, `meta-description-too-short`, `title-too-short`
- **Scram:** `canonical-missing`, `clickjacking-unprotected`, `csp-missing`, `h1-missing`, `meta-description-missing`, `og-image-missing`, `sitemap-missing`, `jsonld-missing`, `nosniff-missing`, `og-incomplete`, `title-too-short`
- **Smash Board:** `canonical-missing`, `sitemap-missing`, `title-too-long`

**Not audited: wilourin.com.** The domain doesn't resolve (`ENOTFOUND`): Vercel reports *"wilourin.com is not configured properly"*. The domain uses GoDaddy nameservers without the DNS records Vercel needs, and the project's `.vercel.app` address redirects to the broken domain. Fix: add the records shown by `vercel domains verify wilourin.com` at GoDaddy (or switch the nameservers to Vercel), then re-audit.

## Browser rendering check (2026-12-10)

After browser rendering shipped (PRs #33 and #34), Scram was audited again on production (report `Y0WWwRqoAWIC`). Its page was opened in the isolated browser, and the report says so. Still **1 page, 61/100**, with the same issues: opened in a real browser, Scram's start page has no links at all (it uses buttons: "Host a game", "Join with a code"), so 1 page is the whole site, not a limit of the audit. The two audits before the fix fell back to HTML-only: `lfYKlYVhxxT5` (first-time setup, expected) and `XIgpGXQaOhQ1` (the IPv6 CIDR bug, AI-MISTAKES #35).

## After fixes

[PLACEHOLDER: re-audit each site after applying the fix prompts, with the date and commit.]
