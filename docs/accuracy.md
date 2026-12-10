# Accuracy: Agent Audit vs claude-seo

Spec 19. A small, labelled test of the page-level checks both tools share. Real runs, reproducible with `npm run eval`.

## Method
- **Test pages:** 32 small pages in [`eval/corpus/`](../eval/corpus), 18 shared categories (title, description, headings, canonical, noindex, alt text, `lang`, viewport, Open Graph, JSON-LD, meta refresh, mixed content). They include clean pages, single-problem pages, one page with several problems, and tricky cases: an SVG `<title>`, `max-image-preview:none` (not a noindex), noindex sent as a header, an empty `lang`, a relative self-canonical, an `http://` link (not mixed content) and a trailing-slash canonical.
- **Answer key:** [`eval/corpus/labels.json`](../eval/corpus/labels.json), written by hand with a reason for every label and **committed before either tool ran** (commit `1e77e73`).
- **Agent Audit:** the same pure functions the live audit uses (`parsePage`, `runPageChecks`, `securityPageIssues`).
- **claude-seo 2.7.1:** its deterministic `scripts/page_checks.py --file … --base-url …` (no model, no network).
- **Matching:** each tool's own check ids mapped to the shared categories in [`eval/categories.json`](../eval/categories.json). Checks only one tool has are left out (for example claude-seo has no "description too short" finding, and Agent Audit has no URL-hygiene checks).
- **Scoring:** precision (when it reports a problem, how often it's real) and recall (of the real problems, how many it found), per category and overall (micro-averaged). Running it twice gives byte-identical results.

## Results: 2026-12-10

Tools: Agent Audit (this repo) and claude-seo 2.7.1 (scripts/page_checks.py).

| Category | Agent Audit precision | Agent Audit recall | AA false alarms | AA missed | claude-seo precision | claude-seo recall | CS false alarms | CS missed |
|---|---|---|---|---|---|---|---|---|
| `title-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `title-too-long` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `title-too-short` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `description-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `description-too-long` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `h1-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `h1-multiple` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `canonical-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `canonical-elsewhere` | 100% | 100% | 0 | 0 | 100% | 50% | 0 | 1 |
| `noindex` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `img-alt-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `lang-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `viewport-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `og-image-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `jsonld-invalid` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `og-url-mismatch` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `meta-refresh` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `mixed-content` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| **Overall** | 100% | 100% | 0 | 0 | 100% | 96% | 0 | 1 |

Disagreements with the labels:

| Tool | Page | Category | Kind |
|---|---|---|---|
| claude-seo | `canonical-trailing-slash` | `canonical-elsewhere` | missed |

## What the results mean (and don't)
- **Both tools are accurate on the basics.** Neither raised a single false alarm on these 32 pages. Agent Audit matched every label; claude-seo matched every label but one.
- **The one disagreement is a judgement call, not a bug.** claude-seo deliberately treats `/page` and `/page/` as the same URL ("treated as self-referencing" in its code). The answer key counts them as different URLs, because they are different addresses to a crawler. **If that page is left out, both tools score 100% precision and 100% recall.**
- **Honest limits of this test:**
  - It's small (32 pages).
  - It covers page-level checks only: no crawling, links, redirects or security headers.
  - **The answer key was written by the same AI-assisted process that built Agent Audit,** and Agent Audit's thresholds were set to match the same published guidance claude-seo uses. So this shows the two tools **agree with each other and with the written rules**. It doesn't prove Agent Audit is better.
  - A stronger test would use labels from an independent reviewer and real pages from many sites.
- **Nothing in Agent Audit was changed because of this run.**

## Reproduce
```bash
npm run eval
```
This needs Python 3 with claude-seo's requirements installed. `CLAUDE_SEO_DIR` points at claude-seo's `skills/seo` folder (default `~/.claude/skills/seo`). Results are written to `eval/results.json` and `eval/results-table.md`.
