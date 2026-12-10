# Spec 19: Accuracy evaluation vs claude-seo (V1)

## Plain-English goal
Prove how **accurate** Agent Audit is, not just that it runs. We build a small test set of web pages where we know the right answers, run **Agent Audit** and **claude-seo** (a well-known SEO auditing toolkit, MIT licence) on the same pages, and publish how often each one is right. Where Agent Audit loses, we say so.

## Method
1. **Labelled corpus:** `eval/corpus/`, about 30 small HTML pages. Each has a `labels.json` listing exactly which problems it has, by category: for example `title-missing`, `noindex`, `img-alt-missing`. Pages include clean ones, single-problem ones, mixed ones and tricky ones: an SVG `<title>`, `max-image-preview:none`, `noindex` set in a header, hex inside a CSS selector, and look-alike API keys. The labels are written by hand **before** either tool runs, and each label has a one-line reason.
2. **Shared categories only:** about 12 page-level categories both tools claim to cover (title missing/long/short, description missing/long, h1 missing/multiple, canonical missing, noindex, image alt missing, html lang missing, viewport missing, Open Graph image missing, invalid JSON-LD). Each tool's own ids are mapped to these categories in one reviewed table. Site-level and security checks are out (claude-seo's page script doesn't do them).
3. **Running claude-seo deterministically:** its `scripts/page_checks.py --file page.html --base-url URL` (no model, no network). The exact claude-seo version (git commit) is recorded.
4. **Running Agent Audit:** `parsePage` plus `runPageChecks` on the same files.
5. **Scoring per category:** true positives, false positives and false negatives against the labels, then **precision** (when it reports a problem, how often it's real) and **recall** (of the real problems, how many it found), plus overall F1.
6. **Report:** `docs/accuracy.md`, with the date, both tool versions, a per-category table, every disagreement listed with the page, and what we changed (if anything) because of it.

## Requirements
- `npm run eval`: one command that runs both tools and writes `eval/results.json` and the tables in `docs/accuracy.md`.
- Python with claude-seo's dependencies is needed only for `npm run eval`, never for `npm test` or CI.
- If Agent Audit is wrong on a labelled case, the fix goes in a **separate** PR with its own test. This PR only measures.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Unit: the scoring function on a tiny hand-made confusion set → exact precision, recall and F1 | The maths is right |
| T2 | Unit: every corpus page has `labels.json`, every label is a known category with a reason | The test set is complete and explained |
| T3 | Unit: the mapping table covers every category for both tools (no category silently unmapped) | We can't quietly drop a category we lose on |
| T4 | Run `npm run eval` twice → identical results | Deterministic, repeatable numbers |

## Honesty rules
- **Labels are fixed before running either tool.** If a label turns out wrong, it's corrected in a separate commit with the reason, and both tools are re-run.
- No cherry-picking: every page and category is reported, including the ones where claude-seo wins.

## Out of scope (V2)
- Site-level, link and security checks (needs a crawl comparison).
- The model-driven parts of claude-seo (non-deterministic).
- Large real-world samples.
