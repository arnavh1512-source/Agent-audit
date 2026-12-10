---
name: add-audit-check
description: Use when adding a new audit check (a new kind of SEO, HTML, link, redirect or site-file problem) to Agent Audit, or changing an existing check's rule or severity. Walks through the spec, the failing fixture test, the rule, the catalog entry and the PR, so no step is missed.
---

# Add an audit check to Agent Audit

A check is complete only when **all five** exist: a rule, a catalog entry, a failing-then-passing fixture test, clean fixtures that stay clean, and a PR that says what the test proves. Read `AGENTS.md` first; it wins any conflict with this file.

## 1. Decide where it lives

- **Page check**: needs only one page's HTML (titles, tags, images). Goes in `src/lib/checks/page.ts`. If it needs new data from the HTML, add a field to `PageData` in `src/lib/checks/types.ts` and fill it in `src/lib/checks/parse.ts`. That's the only place that reads HTML.
- **Site check**: needs several pages, link statuses, the sitemap or robots.txt. Goes in `src/lib/checks/site.ts`. If it needs data that requires a network request, collect it in `src/lib/audit/collect.ts` **through `safeFetch`**, never in the check.

Checks are **pure functions**: data in, issues out. No network, no globals, no randomness.

## 2. Write the spec

Add `specs/NN-<name>.md` (or extend the current milestone's spec): the rule in one sentence, the id (kebab-case), the severity (follow PLAN.md §5: critical = breaks indexing or access, warning = hurts quality, info = worth knowing), test cases, and what each proves.

## 3. Write the failing test first

- Page check: add the fault to `tests/fixtures/pages/broken.html` and add the expected `[id, severity]` row, in order, to the exact list in `tests/unit/checks/page.test.ts`. Add a focused test for the edge case (the input that must **not** be flagged).
- Site check: add a planted fault to `tests/fixtures/sites/faulty/` and the expected row to `tests/integration/audit/run.test.ts`, plus a unit test with hand-made data in `tests/unit/checks/site.test.ts`.
- Run `npm test` and **see it fail** for the right reason.

## 4. Implement the rule

```ts
add("your-check-id", "warning", `Plain sentence including the actual value found: "${value}"`);
```

- The `detail` quotes what was found (title text, URL, count). Fix prompts are built from it, and `sanitize()` in `src/lib/report/prompt.ts` makes scraped text safe there. Don't build prompts yourself.
- **Never hand-count** lengths or positions in tests; compute them with code (AI-MISTAKES #14).

## 5. Add the catalog entry

In `src/lib/report/catalog.ts`: `title`, a 1–2 sentence `explanation` (what's wrong and why it matters, in plain English), `instructions` (what Claude Code should do) and `verify` (how it proves it's done). `tests/unit/report/report.test.ts` **fails if the id has no entry**.

## 6. Prove both directions

- `tests/fixtures/pages/clean.html` and `tests/fixtures/sites/clean/` must still produce **zero** issues.
- **If your rule requires something every correct page must have** (like `lang` or a viewport tag), add it everywhere "correct" pages are built, or unrelated tests will start failing: `tests/fixtures/pages/clean.html`, the pages in `tests/fixtures/sites/clean/` and `tests/fixtures/sites/faulty/`, the `GOOD` and `head()` helpers in `tests/unit/checks/page.test.ts`, and `page()` in `tests/unit/checks/site.test.ts`. If you add a field to `PageData`, that `page()` helper needs it too. (Learned while adding `html-lang-missing`, PR #18.)
- In focused tests built from `GOOD`, remove the tag you're testing from `GOOD` first. A duplicate tag means the parser reads the first (correct) one.
- Break your rule on purpose once, confirm the test goes red, restore it.

## 7. Check everything, then open the PR

```bash
npm run lint && npm run typecheck && npm test && npm run test:e2e
```

The dogfood test (`tests/e2e/dogfood.spec.ts`) runs Agent Audit on its own site. If your check flags our own pages, either fix our pages or reconsider the rule.

Open one PR with the five sections from `.github/pull_request_template.md`. List the new test and what it proves, and the deliberate break you did.
