# Spec 21: One audit, every issue (no fix loops)

## Plain-English goal
Arnav's rule: **one audit must show every issue at once.** If you fix everything a report lists (following its fix prompts), the next audit must score **100**: no second wave of problems appearing only after the first wave is fixed. Where an audit can't see everything (its limits), it must say so up front, so a 100 is never misleading.

## Why loops happen today (found in the code, 2026-12-10)
1. **Cut-off lists:**
   - Fix prompts list only the first 20 affected items (`MAX_LISTED = 20`, "and N more").
   - Some issue details show only 3 or 5 items (duplicate titles, duplicate descriptions, mixed content).
2. **Fixes that create new issues:**
   - Adding a missing title can produce "title too short".
   - Fixing a canonical without fixing `og:url` produces "og:url mismatch" (seen on a real site: AdjudoAI).
   - Adding JSON-LD can produce "incomplete JSON-LD".
   - Each catalog entry's instructions give only part of the target.
3. **Silent limits:** at most 30 pages, 150 extra link checks and a 60-second crawl budget; pages skipped by robots.txt; client-rendered sites that look like 1 page. Today only the link limit is reported (`links-not-checked`).

## Requirements
1. **No cut-off lists anywhere:**
   - Every affected URL and value appears in the report, the fix prompt and the MCP output.
   - Long lists stay readable: the report page collapses them behind a "Show all N" button (keyboard accessible).
   - Fix prompts include every item (a large-list safety cap of 500 items applies, and the prompt says how to get the rest from the report link).
2. **Complete fix targets:**
   - Every catalog entry's "What to do" states the **full** passing state, not just the missing piece. For example, title: "add a unique title of 30–60 characters".
   - Related checks are fixed together. For example, the canonical prompt also says "keep og:url equal to the canonical".
   - A reviewed table in the spec appendix lists each check and the checks its fix could trigger.
3. **Coverage shown up front:** a "What this audit covered" box on the report (and in MCP and the GitHub Action summary) lists:
   - pages audited out of the limit;
   - pages found but not audited (over the limit, the time budget, robots.txt);
   - links not checked;
   - and a "this site may be built in the browser" warning when only 1 page is found on a site that links nowhere in its HTML.
   - When coverage is incomplete, the score is labelled "score for the audited pages", and a 100 shows "100 for what we could check".
4. **The checking itself doesn't change:** same checks, same severities, same score formula. This spec is about completeness and instructions.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | **Convergence:** new fixture `faulty-fixed` = the `faulty` site with every issue fixed by following each fix prompt's instructions **literally**. Its audit → score 100, zero issues | Fixing what one report says gives 100, with no second wave |
| T2 | **Cascade pairs:** for each check whose fix could trigger another (the appendix table), a before/after fixture pair where "after" follows the instructions literally → the after page has zero issues | No fix creates a new issue |
| T3 | A fixture with 25 pages sharing one title → the report, fix prompt and MCP output list all 25 URLs | No cut-off lists |
| T4 | Crawl capped (maxPages 2 on the basic fixture) → the coverage box lists the pages not audited, and the score is labelled partial | Limits are visible, never silent |
| T5 | A single-page site with no links in its HTML → the "may be built in the browser" warning | The common real-world case (4 of Arnav's 5 sites) is explained |
| T6 | The existing exact-match tests still pass (only `detail` strings change where lists were cut) | Same checks, same results |
| T7 | axe WCAG AA on a report with a long collapsed list, in both themes; the "Show all" button works by keyboard | Accessible |

## Out of scope (V2)
- Raising the 30-page and 150-link limits (cost and time); instead they're shown clearly.
- Rendering JavaScript to see client-built pages.

## Open question
1. **Should this go first,** before the GitHub Action, the accuracy test and the AI plan? (Recommended: yes. They all build on reports being complete.)

## Appendix: cascade table (reviewed 2026-12-10)
A **cascade** is a fix that could trigger a different check. The test that enforces this table is `tests/unit/report/cascade.test.ts`. If a fix instruction stops naming its full target, that test fails.

| Fixing… | could trigger… | so its instruction says |
|---|---|---|
| title too long / too short | the opposite length issue, duplicate titles | 30–60 characters, unique |
| description too long / too short | the opposite length issue, duplicate descriptions | 120–160 characters, unique |
| canonical missing / multiple / elsewhere / broken / loop | og:url mismatch | keep og:url the same as the canonical |
| Open Graph incomplete | og:url mismatch | og:url the same as the canonical |
| invalid JSON-LD | incomplete JSON-LD | `@context` and `@type` on every item |
| image alt missing | filename-style alt text | a description, not a file name or filler word |
| broken link (by creating the page) | every page-basics check on the new page | title, description, one `<h1>`, canonical, Open Graph, sitemap |
| redirect chain / loop | temporary redirect | one permanent hop (301 or 308) |
| no HTTPS | HSTS missing, insecure cookies (these only apply on HTTPS) | add Strict-Transport-Security and `Secure` cookies |
| no CSP | clickjacking (a CSP without `frame-ancestors`) | include `frame-ancestors` |
| no sitemap | noindex pages in the sitemap (critical) | list indexable pages only |

**Known exception:** a canonical deliberately left pointing elsewhere (a true duplicate) stays reported as information. The instruction says so, so it's a choice, not a loop.

**Implementation notes:**
- Fix prompts' "change only what's needed" line now allows "any related tags named above", so an agent doesn't refuse the related fix.
- The report page already folds each issue type into an expandable section. It now lists every occurrence inside it, with no "…and N more", instead of adding a separate "Show all" button.
