# Agent Audit — Project Plan

> Status: **APPROVED 2026-12-09** ("do as the job asks for"). Decisions are recorded at the bottom of this file.
> Repo: https://github.com/arnavh1512-source/Agent-audit
> Author: Arnav (directing AI coding agents) · Plan drafted with Claude Code

---

## 1. What we are building (one paragraph)

Agent Audit is a small web app. You paste a website URL. It politely crawls up to 30 pages of that site and checks for mistakes AI coding agents often make: missing or duplicate titles, wrong canonical tags, redirect chains, missing alt text, broken internal links, missing sitemap, and so on. It gives the site a score, groups the problems by severity, explains each one in plain English, and gives you a **ready-to-paste prompt for Claude Code** that fixes it. Each report gets its own shareable URL. A second tool, the **Design Check**, takes pasted CSS or Tailwind classes and flags raw hex colours and default palette classes (like `bg-emerald-500`) that should be semantic design tokens.

## 2. Why this project (target role)

Target: **Spektra Systems, "AI-Native Software Engineer – Trainee"** (remote, India, freshers).
This project is built to show each thing the posting asks for, with evidence in the repo:

| The posting asks for… | Where the evidence will be |
|---|---|
| Turn requirements into agent-ready specs with acceptance criteria and test cases | `/specs/*.md`, one per feature, written **before** the code |
| Review agent output before raising a PR: edge cases, security | A "Self-review" section in every PR description, plus `SECURITY.md` |
| Tell a test that proves something from one that just passes | Every test has a `// Proves:` comment; fixture sites with **known** faults **and** a clean fixture that must produce zero issues |
| Unit, integration and Playwright e2e tests | Vitest unit and integration tests, Playwright e2e tests |
| Note where agents repeatedly go wrong; improve AGENTS.md and skills | `AGENTS.md` (updated when a mistake repeats), `AI-MISTAKES.md`, and a project Claude Code skill (`.claude/skills/add-audit-check/`) |
| Technical SEO basics | The product itself is an SEO checker, and the landing page has its own SEO done correctly |
| Design system awareness; spotting generic pages | OKLCH semantic tokens, dark and light theme, the Design Check feature |
| Ship through CI/CD | GitHub Actions on every PR; Vercel preview deploys and a production deploy |
| Clear PR descriptions and short notes on what was built and why | PR template: What / Why / How tested / Risks / Self-review |
| Curiosity about *why* the code works | `LEARNING.md` written by you in your own words, plus quizzes after every feature |
| HTTP, REST APIs, relational databases and SQL | `POST /api/audit` REST endpoint; hand-written SQL migrations in `supabase/migrations/*.sql` (tables, an index, an atomic rate-limit function), explained in LEARNING.md |
| Give agents the right context and run them in parallel | AGENTS.md + specs as context; milestones 4 (page checks) and 9 (design check) don't depend on each other, so they're built by two agents in separate git worktrees, and the PRs note it |
| LLM APIs, MCP servers, Claude Code skills (nice to have) | The project skill in milestone 11; *optional stretch:* a small MCP server exposing `audit_site` as a tool (see Question 9) |

*Note:* Spektra deploys on Azure; we deploy on Vercel because you asked for it. "What I'd build next" in the README can mention an Azure deployment as a stretch goal. **[Your call; see Question 7.]**

## 3. Stack and key decisions

| Area | Choice | Why (in one line) |
|---|---|---|
| Framework | Next.js **16.x** (latest stable at scaffold time, currently 16.5.1), App Router, TypeScript strict | You asked for it; it's in the job's stack |
| Styling | Tailwind CSS v4 with `@theme` tokens in OKLCH | Semantic tokens such as `--color-surface` and `--color-danger`, never raw hex in components |
| Theme | Light and dark through CSS variables plus `prefers-color-scheme`, with a manual toggle stored in `localStorage` (no flash on load) | A required feature |
| HTML parsing | `cheerio` | Fast, server-side, jQuery-like selectors, no browser needed |
| robots.txt | `robots-parser` | Well-tested parser; writing our own is a classic source of bugs |
| IP checks | `ipaddr.js` | Correctly parses IPv4, IPv6 and IPv4-mapped IPv6, which hand-written regexes get wrong |
| HTTP | Node `fetch` (undici) with a **custom DNS lookup** that checks and pins the IP | Needed to stop DNS-rebinding SSRF (see §6) |
| Storage | **Supabase Postgres**: tables `reports` and `rate_limits`. Accessed only from the server with the service-role key; RLS on, with no public policies | Shareable report URLs need storage. In-memory rate limits don't work on serverless, because each instance has its own memory |
| Validation | `zod` for API input | Reject bad input at the boundary |
| Unit tests | Vitest | Fast, TypeScript-native |
| E2E tests | Playwright (the pre-installed version) | Required; it's in the job post |
| CI | GitHub Actions: lint, typecheck, unit, e2e | Runs on every PR |
| Hosting | Vercel (Node runtime, Fluid Compute; not Edge, which is deprecated) | Required |
| Package manager | npm | Simplest, nothing extra to explain |

**Things we will NOT add (keeping the MVP small):** user accounts, payments, a job queue, headless-browser rendering of JavaScript-only sites, and an "AI" layer in the product. The fix prompts are templates, not LLM calls. That keeps it free to run and deterministic to test.

## 4. Architecture

```
Browser ──POST /api/audit {url}──▶ Route Handler (Node runtime)
                                    1. zod-validate input
                                    2. rate-limit by hashed IP (Supabase RPC)
                                    3. crawl(url)  ──▶ safeFetch() ──▶ target site
                                    4. runChecks(pages) → issues[]
                                    5. score(issues), add explanations + fix prompts
                                    6. save report → Supabase → return { id }
Browser ──▶ /report/[id]  (Server Component reads report, renders it, shareable)
Browser ──▶ /design-check (runs entirely in the browser; no fetch, no SSRF surface)
```

Folder layout (planned):

```
src/
  app/
    page.tsx                  landing page (SEO done right)
    audit/page.tsx            URL input form
    report/[id]/page.tsx      report page (shareable)
    design-check/page.tsx     design checker
    api/audit/route.ts        POST endpoint
    sitemap.ts, robots.ts, opengraph-image.tsx
  lib/
    security/safe-fetch.ts    SSRF-safe fetch (THE most important file)
    security/ip.ts            private/reserved IP classification
    security/rate-limit.ts
    crawler/crawl.ts          BFS crawler, same-domain, limits
    crawler/robots.ts         robots.txt fetch + rules
    checks/page/*.ts          one file per page-level check (pure functions)
    checks/site/*.ts          cross-page checks (duplicates, canonical loops, broken links, sitemap)
    checks/registry.ts        list of all checks, their severity and fix-prompt templates
    scoring.ts
    design-lint/lint.ts       hex + default-palette detector
    db/reports.ts             Supabase access (server-only)
  styles/tokens.css           OKLCH design tokens (light + dark)
tests/
  fixtures/sites/<name>/      static HTML sites with KNOWN faults + expected.json
  fixtures/sites/clean/       a correct site → must produce ZERO issues
  unit/…  integration/…  e2e/…
specs/                        one spec per feature, written before code
```

**Key design idea: checks are pure functions.** Each check takes parsed page data and returns a list of issues. It does no network calls, so we can test every check against fixture HTML in milliseconds, without the internet.

## 5. The checks: exact rules (to be confirmed in specs)

Severities: **critical** (breaks indexing or access), **warning** (hurts quality or SEO), **info** (worth knowing).

| Check | Rule | Severity |
|---|---|---|
| Title missing | No `<title>` or it's empty | critical |
| Title too long / too short | More than 60 characters / fewer than 30 | warning / info |
| Title duplicate | Same title on 2+ crawled pages | warning |
| Meta description missing / duplicate | Missing; same on 2+ pages | warning |
| Meta description length | More than 160 characters / fewer than 120 | info |
| **noindex** | Page has `<meta name="robots" content="noindex">` or an `X-Robots-Tag: noindex` header (a classic agent mistake: a staging setting shipped to production) | critical if the page is the homepage or listed in the sitemap, otherwise warning |
| Canonical missing | No `<link rel="canonical">` | warning |
| Canonical points elsewhere | Resolved canonical ≠ the page's own normalised URL | info if same-site, warning if off-site |
| Canonical target broken | Canonical URL redirects or returns non-200 | critical |
| Canonical loop | A→B→A, or a longer cycle, following canonicals | critical |
| Multiple canonicals | More than one canonical tag | critical |
| Canonical + noindex conflict | Page says "index this URL instead" and "don't index me" at once | warning |
| Redirect chain | More than 1 hop to reach the final URL | warning |
| Redirect loop | A URL repeats in its redirect path | critical |
| Temporary redirect for a permanent move | Internal link reaches its page through a 302/307 | info |
| Meta refresh redirect | `<meta http-equiv="refresh">` used as a redirect | info |
| **HTTPS** | The `http://` version of the start URL doesn't redirect to `https://` | critical |
| H1 count | 0 h1 = warning; more than 1 = info (claude-seo notes multiple h1 "rarely matters on its own") | — |
| Open Graph | Missing `og:title`, `og:description`, `og:image` or `og:url` | warning (`og:image`), info (others) |
| og:url ≠ canonical | `og:url` points somewhere other than the canonical | info |
| JSON-LD missing | No `application/ld+json` on the homepage | info |
| JSON-LD invalid | `JSON.parse` fails | critical |
| JSON-LD incomplete | Missing `@context` or `@type` | warning |
| Image alt missing | `<img>` with **no** `alt` attribute. (`alt=""` is valid for decorative images, so it is *not* flagged) | warning |
| Image alt is a filename or filler | `alt` looks like a filename (`IMG_2041.jpg`) or is just "image", "photo", "picture" | info |
| Broken internal link | A same-domain link returns 4xx/5xx or fails | critical |
| sitemap.xml | Not at `/sitemap.xml` and not listed in robots.txt | warning |
| robots.txt | Missing (404) | info |

*Rules cross-checked on 2026-12-09 against AgriciDaniel/claude-seo v2.7.1 (MIT): `skills/seo/references/quality-gates.md`, `skills/seo-page/SKILL.md`, `skills/seo-technical/SKILL.md`. Changes made after the check: added title/description minimums, noindex, canonical+noindex, temporary redirects, meta refresh, HTTPS, og:url vs canonical, filename alt text; downgraded multiple h1 from warning to info and missing h1 from critical to warning. Character limits are display heuristics (Google cuts by pixel width), so length issues are never critical.*

**Limits stated honestly in the README:** we don't run JavaScript (sites that render only in the browser will look empty), and JSON-LD is checked for structure only, not against the full schema.org vocabulary.

**Score (proposed):** start at 100 and subtract per *issue type*, not per occurrence, so 30 images missing alt don't drive the score to zero. Critical: −15 for the first page affected, −2 for each additional page, capped at −25 per type. Warning: −5, then −1, capped at −10. Info: −1, capped at −3. Floor of 0. The formula is shown on the report page so the score isn't a mystery number. This is open to change in the scoring spec.

**Fix prompts:** every issue type has a template that names the exact pages and values found. For example: *"In this Next.js site, the pages /about and /pricing have the same `<title>` 'Home | Acme'. Give each page a unique title under 60 characters using the Metadata API (`export const metadata` or `generateMetadata`). Don't change any other metadata. Then confirm by listing each route and its new title."*

## 6. Security plan (detail goes in SECURITY.md)

Fetching a URL the user typed is **SSRF** (Server-Side Request Forgery): an attacker could make *our server* request `http://169.254.169.254/` (cloud metadata), `http://localhost:5432`, or internal company IPs. Protections:

1. **Scheme allowlist:** only `http:` and `https:`. That rejects `file:`, `ftp:`, `gopher:` and `data:`.
2. **No credentials in URLs:** reject `http://user:pass@host`.
3. **Port allowlist:** 80 and 443 only (plus the default ports).
4. **DNS resolve, then check every resolved IP** against blocked ranges: loopback, private (10/8, 172.16/12, 192.168/16), link-local (169.254/16, which includes cloud metadata), CGNAT 100.64/10, 0.0.0.0/8, multicast, reserved, IPv6 `::1`, `fc00::/7` and `fe80::/10`, IPv4-mapped IPv6 `::ffff:127.0.0.1`, and others. Decimal or hex IP tricks (`http://2130706433/`) are normalised by the URL parser before the check.
5. **Pin the IP (anti DNS-rebinding):** the IP we checked is the IP we connect to, through a custom `lookup` on the HTTP agent. Otherwise an attacker's DNS could answer "public IP" for the check and "127.0.0.1" for the real connection.
6. **Manual redirects:** at most 5 hops, and **every hop is re-validated** through steps 1–5. A public site redirecting to `http://localhost` is the classic bypass.
7. **Timeouts:** 8 s per request; 60 s budget for the whole audit (it returns a partial report if exceeded).
8. **Response size cap:** stop reading after 2 MB; only parse `text/html`.
9. **Crawl limits:** 30 pages, same registrable domain only, and at most 150 link checks. Polite concurrency (3 at a time) with a short delay between requests.
10. **robots.txt respected**, for our user agent and `*`.
11. **Clear user agent:** `AgentAuditBot/0.1 (+https://<our-domain>/bot)`, with a `/bot` page explaining what we do and how to block us.
12. **Rate limit:** 5 audits per IP per hour. IPs are stored as a salted SHA-256 hash, never raw.
13. **Output safety:** text scraped from audited sites is rendered as text (React escapes it). There is no `dangerouslySetInnerHTML` for scraped content.

**Test-only escape hatch (a known risk, documented):** end-to-end tests must crawl a local fixture server on `127.0.0.1`, which the SSRF guard blocks. Plan: unit and integration tests inject an `allowLoopback` option directly in code. For Playwright, an env var `AGENT_AUDIT_TEST_ALLOW_LOOPBACK=1` is honoured **only when `VERCEL` is not set**, and a unit test proves it is ignored when `VERCEL=1`. This is written up in SECURITY.md as a risk.

## 7. Testing strategy

- **Fixture sites** in `tests/fixtures/sites/`: for example `broken-seo/`, `canonical-loop/`, `redirects/` and `clean/`. Each has an `expected.json` listing the *exact* issues it should produce.
- **Why both directions matter:** a test that only checks "issues.length > 0" passes even when the checker flags everything. So each fixture test asserts the **exact** set of issues, and the `clean/` site must produce **zero**. That catches false positives.
- **Every test carries a `// Proves:` comment.** Example: `// Proves: a redirect from a public URL to 127.0.0.1 is blocked at the second hop, not just at the first request.`
- **Integration:** a real local HTTP server serves the fixtures, so redirects, robots.txt and 404s are actually exercised over HTTP.
- **E2E (Playwright):** (1) enter a fixture URL, see the report with the expected issues and a working share link; (2) enter `http://127.0.0.1` with the test flag off and see a "blocked" error (this proves the SSRF guard is wired into the real route, not only the unit); (3) theme toggle persists; (4) design check flags pasted hex and palette classes.
- **Sanity check that tests can fail:** for key checks I'll briefly break the code, show that the test goes red, then restore it, and record that in the PR.

## 8. How we'll work (team workflow)

For **every feature**:
1. Write `specs/NN-feature.md`: goal, acceptance criteria, test cases, out of scope.
2. Create a branch `feat/<name>` from `main`.
3. Make small commits: tests and fixtures first where practical, then implementation.
4. Self-review against a checklist (edge cases, security, error states, accessibility) and write down the findings.
5. Open a PR with: **What changed · Why · How tested · Risks · Self-review findings**.
6. CI must be green. **You review and merge** (recommended, so you've read every PR; see Question 3).
7. **Quiz: 3 questions.** We don't start the next feature until you've answered.
8. You update `LEARNING.md` in your own words.

**Docs kept up to date throughout:**
- `AGENTS.md`: project rules for any AI agent (tokens not hex, checks are pure, never weaken SSRF, every test has "Proves:", no invented metrics). Updated whenever a mistake repeats.
- `AI-MISTAKES.md`: real mistakes only, each with what happened, how it was caught and how it was fixed. It starts empty. Never padded.
- `LEARNING.md`: **you** write this. I'll create headings with prompts but not answers.
- `SECURITY.md`: each protection, the attack it stops, and the test that proves it.

## 9. Milestones: one branch and one PR each

| # | Branch | What | Quiz topic after |
|---|---|---|---|
| 0 | `main` (initial commit) | PLAN.md only, as a base for PRs | — |
| 1 | `chore/scaffold` | Next.js, Tailwind v4, OKLCH tokens, theme toggle, ESLint, Vitest, Playwright, **GitHub Actions CI**, AGENTS.md, AI-MISTAKES.md, LEARNING.md skeleton, PR template | App Router basics, design tokens, CI |
| 2 | `feat/safe-fetch` | SSRF-safe fetcher + SECURITY.md + many attack-case tests | SSRF protections |
| 3 | `feat/crawler` | robots.txt, same-domain BFS, URL normalisation, limits, redirect tracking | Crawling |
| 4 | `feat/page-checks` | Title, meta, h1, OG, JSON-LD, alt, with fixtures | Parsing and checks |
| 5 | `feat/site-checks` | Duplicates, canonical (elsewhere, broken, loops), redirects, broken links, sitemap and robots | Canonical logic |
| 6 | `feat/scoring-fix-prompts` | Score formula, explanations, fix-prompt templates | Scoring trade-offs |
| 7 | `feat/report-storage` | Supabase schema and migrations, `/api/audit`, rate limit | Rate limiting, server-only secrets |
| 8 | `feat/report-ui` | Report page, severity groups, copy-prompt buttons, share URL, e2e | Testing: what e2e proves |
| 9 | `feat/design-check` | Hex and palette linter + page + tests | Regex edge cases |
| 10 | `feat/landing-seo` | Landing page, metadata, sitemap.ts, robots.ts, OG image, JSON-LD, `/bot` page | Technical SEO |
| 11 | `chore/agent-skill` | `.claude/skills/add-audit-check/SKILL.md`: how an agent adds a new check correctly | Skills / agent context |
| 12 | `chore/lighthouse` | Run Lighthouse; fix until all four categories are ≥ 90; record **real** scores | Core Web Vitals |
| 13 | `docs/real-site-audits` | Audit your dental clinic and portfolio sites; before and after (**needs you**) | — |
| 14 | `docs/readme` | README: what, how, limits, next steps; hand-off checklist | — |
| 15 | `chore/azure-deploy` | Azure App Service deploy path: `output: "standalone"`, a GitHub Actions deploy workflow, docs (needs your Azure account to actually run) | Deploy targets compared |
| 16 | `feat/mcp-server` | Small MCP server exposing `audit_site` and `get_report` tools that call the deployed API | MCP basics |

Deployment: connect the repo to Vercel after milestone 1, so every PR gets a preview URL.

## 10. Starred repos: installed and used (updated 2026-12-09)

Arnav asked to "take full advantage of the repos even if it changes the Claude setup". So they're **installed as Claude Code skills** (not copied into this repo), pinned to the commits below, and each one has a job in the workflow (see AGENTS.md › "Agent skills workflow"). `scripts/setup-agent-skills.sh` reinstalls them in a fresh environment.

| Repo (licence) | Pinned at | What it does for this project |
|---|---|---|
| garrytan/gstack (MIT) | `9d8fe5c` | `/review` before every PR (bugs that pass CI); `/qa` on the running app; `/plan-eng-review` on each spec. Its setup adds two hooks to `~/.claude/settings.json`: a destructive-command guard and a session cleanup step. Its credential-blocking pre-push hook is switched on in gstack's config, but it's only installed into a repo when `/gstack-ship` runs there, so it is **not yet active in this repo**. |
| addyosmani/agent-skills (MIT) | `57d90c8` | `spec-driven-development` (spec format), `test-driven-development`, `security-and-hardening` (security self-review), `performance-optimization` and `accessibility-engineering` (Lighthouse milestone), `code-review-and-quality` |
| multica-ai/andrej-karpathy-skills (MIT) | `2c60614` | `karpathy-guidelines`: think before coding, simplicity, surgical changes, verify with tests. Summarised in our own words in AGENTS.md |
| AgriciDaniel/claude-seo (MIT) | `v2.7.1` (`f317970`) | Cross-check of our SEO rules (§5, done); `/seo audit` on Arnav's real sites at milestone 13, to compare against Agent Audit's own findings |
| pbakaus/impeccable (Apache-2.0) | already installed | `critique`/`audit` of the landing page and report UI |
| microsoft/playwright-cli | already installed | Inspecting selectors while writing e2e tests |
| obra/superpowers | already installed | `verification-before-completion`, `systematic-debugging` |

**Deliberately not installed:** DietrichGebert/ponytail and mattpocock/skills (both MIT). They overlap with the Karpathy rules and the addyosmani skills, and several overlapping rule sets give the agent conflicting instructions. Revisit if a gap shows up.

## 11. Definition of done (MVP)

- [ ] All features in §5 work on the fixture sites, with exact-match tests
- [ ] The SSRF test suite covers every protection in §6
- [ ] CI is green on `main`; every feature came through a PR with the 5-part description
- [ ] Deployed on Vercel; a shareable report URL works in production
- [ ] Lighthouse ≥ 90 in all four categories on the landing page and a report page (real numbers recorded)
- [ ] Real audits of your two sites recorded with before and after
- [ ] README, SECURITY.md, AGENTS.md, AI-MISTAKES.md and LEARNING.md complete; placeholders marked `[PLACEHOLDER]`

## 12. Risks

| Risk | Mitigation |
|---|---|
| A 30-page crawl is slow on serverless | Concurrency 3, a 60 s budget, partial reports; Vercel's default function timeout is 300 s |
| SSRF bypass we didn't think of | Layered checks, IP pinning, re-checking each redirect, tests per attack; listed as an open risk in SECURITY.md |
| Sites block our bot or need JavaScript | Documented limit; the report says "N pages blocked or failed" instead of hiding it |
| Flaky e2e tests | Local fixture server only; no real internet in tests |
| Being a nuisance to audited sites | robots.txt, a 30-page cap, polite delay, a clear UA and a `/bot` page |

---

## Decisions log

| Date | Question | Decision | Source |
|---|---|---|---|
| 2026-12-09 | Overall direction | Follow what the Spektra job post asks for | Arnav |
| 2026-12-09 | Supabase | Arnav will provide a Supabase server. Until then, storage sits behind an interface with an in-memory adapter used **only for local dev and tests** | Arnav |
| 2026-12-09 | Who merges PRs | Arnav reviews and merges (mirrors the job: "go through code review with senior engineers") | Claude's default, following the job post |
| 2026-12-09 | Azure | Vercel stays the primary deploy (original requirement). Added milestone 15: an Azure App Service deploy path (Next.js `standalone` output + a GitHub Actions workflow), because the job ships on Azure | Claude's default, following the job post |
| 2026-12-09 | MCP server | Added as milestone 16 (after the core is deployed); the job lists MCP servers as a nice-to-have | Claude's default, following the job post |
| 2026-12-09 | Name / domain | "Agent Audit"; domain `[PLACEHOLDER: production URL]` until deployed | Claude's default |
| 2026-12-09 | Report retention | Reports expire after 30 days | Claude's default; can change |
| 2026-12-09 | Licence | MIT | Claude's default; can change |
| 2026-12-10 | Lessons and quizzes | Build without pausing for lessons; all lessons and quizzes happen step by step at the end | Arnav |
| 2026-12-10 | Production URL | https://ai-crawler-seven.vercel.app/ (Vercel, deploys `main`) | Arnav |
| — | Dental clinic and portfolio URLs | `[PLACEHOLDER]`, needed before milestone 13 | Waiting on Arnav |
