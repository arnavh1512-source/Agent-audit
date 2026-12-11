# Agent Audit

**Find the mistakes your AI coding agent left on your website.**

Agent Audit crawls up to 30 pages of a site and reports the SEO and HTML mistakes coding agents commonly make: duplicate titles, a `noindex` left on from staging, canonicals that point in circles, redirect chains, links to pages that were never built, missing alt text, broken structured data. Each problem comes with a plain-English explanation and a **ready-to-paste fix prompt for Claude Code**. Reports have shareable links.

It also spots **AI slop**: chatbot text left on the page ("Certainly! Here's…"), placeholders like "Lorem ipsum" or "[Your Phone Number]", generic AI-sounding copy, and the stock AI look (purple-blue gradients, emoji used as icons).

A second tool, **Design Check**, flags hard-coded colours (hex, `rgb()`, default Tailwind palette classes) that should be semantic design tokens. It runs entirely in the browser.

> A portfolio project built by directing AI coding agents (Claude Code), with specs, tests and pull requests for every feature. Live site: https://ai-crawler-seven.vercel.app/

## In simple words

**What it is:** a website checker. You paste a website address, and Agent Audit reads the site the way Google and a visitor would, then gives you a score out of 100 and a list of problems.

**Why it exists:** more and more websites are built by AI coding tools (like Claude Code or Cursor). These tools are fast, but they make the same kinds of mistakes again and again, and the mistakes are usually invisible until someone looks closely: a page hidden from Google by accident, two pages with the same title, a link to a page that was never built, a secret key left in the code, or text the AI wrote to the developer that ended up on the live page.

**What happens when you run an audit:**
1. **It visits the site safely.** It opens the start page and follows the site's own links, up to 30 pages. It only reads public pages, follows the site's robots.txt rules, and never attacks or logs in to anything.
2. **If the site is built with JavaScript,** it opens the pages in a real browser inside a sealed-off computer, so it sees what visitors see.
3. **It checks each page against a fixed list of rules** (57 of them): search basics, broken links and redirects, sharing previews, accessibility basics, security basics, and AI slop.
4. **It gives a report:** a score, every problem grouped by how serious it is (critical, warning, info), and for each problem a plain-English explanation and a **ready-to-paste fix message** you can give to your AI coding tool. With several problems, **"Copy all fixes"** gives you one message with every fix in order of importance ([spec 27](specs/27-all-fixes-prompt.md)).
5. **Fix and run it again.** The fix messages describe the full correct result, so fixing everything in one report should give 100 on the next run (a test checks this).

**After you fix things,** run it again: the new report shows **what changed since the last audit** of the same site (score up or down, every problem fixed, every new problem), with a link to the previous report ([spec 26](specs/26-reaudit-diff.md)). Arnav's own sites are re-audited automatically every Monday, and the [watched sites page](https://ai-crawler-seven.vercel.app/watch) shows their latest scores.

**How to read the score:** critical problems (like a page hidden from Google) cost the most, warnings less, and info items are tips. The report also says exactly what was covered (how many pages, which links), so a score never pretends to cover more than it did.

**What "AI slop" means here:** signs that a page was produced by AI and not checked by a person. Agent Audit looks for five of them: chatbot leftovers ("I hope this helps"), placeholder text ("Lorem ipsum", "[Your Company Name]", example.com emails), a pile of AI-sounding marketing phrases ("unlock the power", "seamless", "elevate your"; flagged only when 5 or more appear on one page), the stock purple-blue gradient and gradient text, and emoji used as icons in headings and menus. The first two are warnings; the last three are style tips. The rules come from open-source projects about AI writing and design (credited below).

## What it checks

57 checks (plus one notice when the link-check limit is reached). Severities follow [PLAN.md §5](PLAN.md#5-the-checks-exact-rules-to-be-confirmed-in-specs), cross-checked against [claude-seo](https://github.com/AgriciDaniel/claude-seo).

| Area | Examples |
|---|---|
| Page basics | missing/long/short/duplicate titles and descriptions, `noindex` (critical on the homepage or when the page is in the sitemap), h1 count, orphan pages (in the sitemap but linked from nowhere, [spec 25](specs/25-more-checks.md)) |
| Canonicals | missing, multiple, pointing elsewhere, broken or redirecting target, loops, conflict with `noindex` |
| Redirects and links | chains (>1 hop), loops, temporary 302/307, broken internal links (HEAD, confirmed with GET) |
| Site files | missing sitemap (index followed one level), missing/erroring robots.txt, HTTPS missing or HTTP not redirecting |
| Sharing and structured data | Open Graph image/title/description/url, og:url vs canonical, JSON-LD missing/invalid/incomplete |
| Language versions ([spec 25](specs/25-more-checks.md)) | hreflang codes that aren't real (`en-UK`, `en_US`, with the right code suggested), relative hreflang URLs, a page missing from its own set, missing return links between language versions |
| Accessibility and mobile basics | images without `alt`, filename-style alt text, missing `<html lang>`, missing mobile viewport tag, meta refresh |
| Images ([spec 25](specs/25-more-checks.md)) | images without `width`/`height` (the page jumps while loading), the site's own image files over 500 KB (up to 30 per audit, sized with a HEAD request; off-site images are never requested) |
| AI slop ([spec 24](specs/24-ai-slop-checks.md)) | chatbot text left on the page, placeholder text and fake contacts, 5+ AI-sounding marketing phrases on one page, purple-blue gradients and gradient text, 3+ labels starting with an emoji. Quoted and code text is skipped, so a page about AI isn't flagged for quoting it |
| Security ([spec 17](specs/17-security-checks.md), [spec 23](specs/23-js-secret-scan.md)) | API keys and tokens visible in the page or in the site's own JavaScript files (up to 20 per audit; shown masked), password forms over HTTP, mixed content, missing CSP / HSTS / framing protection / nosniff, cookies without `Secure`, server versions in headers. Passive only: no probing, no attacks |

## How it works

```
POST /api/audit {url}
  → validate (zod + SSRF rules)        src/app/api/audit/route.ts
  → rate limit 5/hour per hashed IP     src/lib/security/rate-limit.ts + hit_rate_limit() in Postgres
  → crawl: same site, robots.txt, ≤30 pages, 3 at a time      src/lib/crawler/
      every request through safeFetch (SSRF guard)            src/lib/security/safe-fetch.ts
  → collect: link statuses, canonical targets, sitemap, HTTPS src/lib/audit/collect.ts
  → page checks + site checks (pure functions)                src/lib/checks/
  → score, explanations, sanitised fix prompts                src/lib/report/
  → save to Supabase, return id → /report/<id>                src/lib/db/
```

- **Checks are pure functions** (data in, issues out), so they're tested against fixture HTML without the internet.
- **Every outbound request goes through one SSRF-safe fetcher**: http(s) only, default ports, every DNS answer must be public, DNS pinning (no rebinding), every redirect re-checked, timeouts and a size cap. See [SECURITY.md](SECURITY.md).
- **Stack:** Next.js 16 (App Router, Cache Components), TypeScript, Tailwind CSS v4 with OKLCH semantic tokens ([DESIGN.md](DESIGN.md)), Supabase Postgres, Vercel.

## Use it from Claude Code, Cursor or any MCP client

Agent Audit is also an **MCP server**, so an AI coding agent can audit a site itself, read the issues and apply the fix prompts, then audit again to check its work ([spec 16](specs/16-mcp-server.md)).

```bash
claude mcp add --transport http agent-audit https://ai-crawler-seven.vercel.app/api/mcp
```

Other clients (Cursor, Codex, VS Code): add a remote **Streamable HTTP** server with the URL `https://ai-crawler-seven.vercel.app/api/mcp`.

| Tool | What it does |
|---|---|
| `audit_site(url)` | Audits up to 30 pages and returns the score, every issue with affected URLs, a fix prompt per issue and one prompt for all of them (`allFixesPrompt`), plus what changed since the previous audit of the same site (10–60 s) |
| `get_report(id)` | Reads a saved report (kept for 30 days) |
| `check_design(code)` | Design Check: finds hard-coded colours and Tailwind palette classes in pasted code |

Then ask your agent something like: *"Audit https://my-site.example with agent-audit and fix the critical issues."*

It has the same protections as the website: the SSRF-safe fetcher, the same 5 audits per hour per IP (shared with the website), and input size limits. Text quoted from audited sites is returned inside a marked data block, with a note telling the agent it's data, not instructions.

## Use it in GitHub Actions

Fail a pull request or deployment when a change introduces serious problems ([spec 18](specs/18-github-action.md)):

```yaml
name: Agent Audit
on:
  deployment_status:
jobs:
  audit:
    if: github.event.deployment_status.state == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: arnavh1512-source/Agent-audit@main
        with:
          url: ${{ github.event.deployment_status.environment_url }}
          fail-on: critical   # critical | warning | never
          fail-on-score-drop: true   # optional: fail when the score is lower than last time
```

- **Outputs:** `score`, `report-url`, `critical`, `warnings` and `score-change` (empty on a site's first audit). A job summary shows the score, the change since the last audit, and a table of problems, with a link to the full report.
- **Limits:**
  - The audit runs on the Agent Audit server, so the URL must be publicly reachable. Vercel previews are login-protected by default.
  - The same 5 audits per hour per IP apply.
  - A rate limit or outage only adds a warning unless you set `fail-on-error: true`.
- **This repo runs it on itself** after every production deploy ([`.github/workflows/agent-audit.yml`](.github/workflows/agent-audit.yml)).

## Run it locally

```bash
npm install
npm run dev            # http://localhost:3000 (in-memory storage, reports vanish on restart)
```

```bash
npm run lint && npm run typecheck && npm test   # unit + integration (Vitest)
npm run test:e2e                                # Playwright: builds the app, serves fixture sites
```

Copy `.env.example` to `.env.local` to use Supabase locally. Database schema: [`supabase/migrations/`](supabase/migrations/).

## How it was built

This is a project about **directing AI agents and checking their work**, so the process is part of the deliverable:

- **Plan first:** [PLAN.md](PLAN.md) with a decisions log.
- **Spec before code:** one spec per feature in [`specs/`](specs/), with acceptance criteria and test cases (one was written late; that's logged).
- **One branch and one PR per feature**, each with *what changed / why / how tested / risks / self-review*.
- **Tests that can fail:** every test has a `// Proves:` comment; fixtures have **exact** expected issue lists; a "clean" fixture must produce zero issues; important tests were deliberately broken once to confirm they go red. 155 unit/integration tests, 21 Playwright tests, including **Agent Audit auditing its own site** and axe-core WCAG 2.1 AA checks in light and dark.
- **Honest mistake log:** [AI-MISTAKES.md](AI-MISTAKES.md) lists every real mistake (mine and the tools'), how it was caught and how it was fixed. When a mistake repeated, a rule went into [AGENTS.md](AGENTS.md).
- **Agent context:** [AGENTS.md](AGENTS.md) (project rules) and a project skill, [`.claude/skills/add-audit-check`](.claude/skills/add-audit-check/SKILL.md).

## Limits

Every report shows **what this audit covered** (pages audited, pages found but left out by a limit, links not checked, and a warning when a site is probably built in the browser), so a score is never mistaken for the whole site. When coverage is complete, fixing every listed issue gives 100: a test proves it ([spec 21](specs/21-complete-reports.md)).

- Reads the HTML the server sends. Sites built in the browser (their HTML links nowhere) are opened in an **isolated browser** in a Vercel Sandbox, up to 10 pages ([spec 22](specs/22-js-rendering.md)). If rendering isn't available (first-use setup, or the free allowance is used up), the audit falls back to the HTML and the report says so.
- At most 30 pages and 150 extra link checks per audit; a 60-second crawl budget.
- Length limits and the score are guidelines I chose, not Google rules (the formula is shown on every report).
- JSON-LD is checked for shape (`@context`, `@type`), not against the full schema.org vocabulary.
- The canonical-loop check only sees loops between crawled pages.
- AI slop checks are English-only fixed phrase lists and patterns, not an "AI-written" score. Gradients defined only in a separate CSS file are missed (Tailwind classes, inline styles and `<style>` blocks are read). The style tips (buzzwords, gradients, emoji) are opinions: if purple is your brand colour, ignore that one.
- Missing reports return HTTP 200 with a not-found page (streaming), marked `noindex`.

## Results

- **Accuracy vs claude-seo** ([docs/accuracy.md](docs/accuracy.md)), 2026-12-10: on 32 labelled pages across 18 shared page-level categories, Agent Audit had 100% precision and 100% recall. claude-seo 2.7.1 had 100% precision and 96% recall; its one miss is a deliberate trailing-slash design choice, not a bug. Small, self-labelled test: see the limits in the doc.

- **Lighthouse on production (2026-12-10):** 98–100 in all four categories on `/`, `/audit` and `/design-check`, mobile and desktop. Report pages: SEO 63 on purpose (`noindex`); mobile performance went from 86 to 96 after PR #23 removed a layout shift (CLS 0.245 → 0). Details: [docs/LIGHTHOUSE.md](docs/LIGHTHOUSE.md).
- **Self-audit on production (2026-12-10):** Agent Audit audited its own live site over HTTPS: **100/100, zero issues** ([report](https://ai-crawler-seven.vercel.app/report/5dCtEkv2bVyu), expires after 30 days).
- **Real-site audits** of Arnav's own live sites ([docs/real-site-audits.md](docs/real-site-audits.md)), 2026-12-10, before fixes: scores 61–87 across five sites, 0 critical. Most common findings: missing canonicals (4 of 5 sites), missing sitemaps (3), and missing security headers (2). After fixes: [PLACEHOLDER].

## What I'd build next

1. **Rendering for every site** (not only browser-built ones), with screenshots.
2. **A background job queue** (Vercel Queues/Workflows) so audits don't run inside the request, with progress streaming to the page.
3. ~~**Scheduled re-audits** with a diff, and a GitHub Action that fails a PR when the score drops~~ Done in [spec 26](specs/26-reaudit-diff.md): "changes since the last audit" on every report, weekly re-audits of Arnav's sites (Vercel Schedule, `/watch`), and `fail-on-score-drop` in the Action.
4. ~~**More checks:** orphan pages, hreflang, image sizes~~ Done in [spec 25](specs/25-more-checks.md) (`lang` and mixed content already existed).
5. **MCP V2:** live progress during an audit, and a local `npx` version for clients that can't use remote servers.
6. **An Azure deployment path** (App Service with `output: "standalone"`), matching where many teams deploy.

## Credits and references

Starred repos used as **process references and installed Claude Code skills** (no code copied): [garrytan/gstack](https://github.com/garrytan/gstack) (pre-PR review), [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills), [multica-ai/andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) (behaviour rules in AGENTS.md), [AgriciDaniel/claude-seo](https://github.com/AgriciDaniel/claude-seo) (check rules cross-check), [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (design review).

The **AI slop rules** ([spec 24](specs/24-ai-slop-checks.md)) are re-implemented from four starred repos (no code copied): [blader/humanizer](https://github.com/blader/humanizer) (MIT; built on Wikipedia's "Signs of AI writing") for chatbot leftovers and overused AI words, [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0) for the purple gradient and gradient-text rules, [heydamir/unslop](https://github.com/heydamir/unslop) (CC BY 4.0) for its "signs of slop" list (gradients, emoji labels), and [Nutlope/hallmark](https://github.com/Nutlope/hallmark) (MIT) for "no emoji as icons".

Libraries: cheerio, robots-parser, ipaddr.js, undici, zod, Playwright, Vitest, axe-core.

## Licence

MIT. See [LICENSE](LICENSE).
