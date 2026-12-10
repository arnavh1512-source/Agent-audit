# Lesson 0: The whole of Agent Audit in one go

*Read this first or last. It ties every other lesson together.*

## 1. What it is, in one sentence
**Agent Audit checks a website for the mistakes AI coding agents commonly make, and gives you a ready-to-paste instruction to fix each one.**

## 2. The problem it solves
More and more websites are now built by AI agents like Claude Code, Cursor and Copilot. They're fast, but they make the **same mistakes again and again**:
- They forget the hidden labels Google needs (titles, descriptions).
- They leave "hide from Google" switched on.
- They write image descriptions like "IMG_2041.jpg".
- They link to pages that don't exist.
- They hard-code colours instead of using the design system.

The site *looks* fine, so nobody notices. Agent Audit notices.

**Who it's for:** anyone who builds sites with AI, from freelancers and small businesses (like a clinic) to teams like Spektra.

## 3. What "SaaS" means here
**SaaS = Software as a Service.** You don't install anything. You open a website, use it, and the work happens on our servers. Gmail and Canva are SaaS too.

## 4. The journey of one audit (the most important part)
Say you type **yourclinic.com** and press **Audit**. Here's everything that happens, in order:

| Step | What happens | Everyday picture | Lesson |
|---|---|---|---|
| 1 | **The form checks your input.** Is it a real web address? Is it too long? | The receptionist checks the form is filled in properly | 2 |
| 2 | **Rate limit:** has this person already run 5 audits this hour? If yes, politely stop. | "Only 5 tickets per person per hour" | 6 |
| 3 | **Safe gate (SSRF protection):** is this address a real public website, not something private inside our own server's network? | A guard who checks the address before the driver leaves | 2 |
| 4 | **Read robots.txt:** the site's own house rules for bots. | Reading the sign on the gate | 3 |
| 5 | **The crawler walks the site:** starting from your page, following links, staying on your site, up to 30 pages, 3 at a time. | The postman with a to-do list | 3 |
| 6 | **Live progress:** the screen shows "12 pages checked…" while this happens. | A delivery tracker | 3 |
| 7 | **The checks inspect every page,** plus the whole site together (46 checks, including 9 security checks). | Inspectors with a checklist | 4 |
| 8 | **The score:** start at 100 and subtract points for each type of mistake, with a cap so one problem can't wipe you out. 90 or more is Good, 50 or more is Needs work, and below 50 is Poor. | A school report card | 5 |
| 9 | **Fix prompts:** for each issue, a ready-made instruction you paste into Claude Code to fix it. | A mechanic's note telling you exactly what to fix | 5 |
| 10 | **Save the report** in the database, with a random share link. It's deleted after 30 days. | Filing the report in a cabinet that clears itself monthly | 6 |
| 11 | **The report page** shows the score, issues grouped by how serious they are, an explanation of each, and the fix prompts. You can share the link. | Handing you the report card | 7 |

**Design Check** is a second, smaller tool. You paste some code, and it finds hard-coded colours (like `#ffffff` or `bg-emerald-500`) that should be design tokens instead (Lesson 8).

## 5. The building blocks (what each piece of technology does)
Think of the product like a **restaurant**:

| Piece | Restaurant picture | What it does for us |
|---|---|---|
| **Next.js** (with TypeScript) | The kitchen *and* the dining room | Builds the pages you see **and** runs the server code (crawler, checks, scoring) |
| **Tailwind + design tokens** | The interior design rules | How everything looks: colours, spacing, dark and light theme |
| **Vercel** | The building we rent | Hosts the site on the internet. Every change gets a test copy first, then goes live |
| **Supabase** (a Postgres database) | The filing cabinet | Stores reports and the rate-limit counters |
| **GitHub** | The recipe book, with history | Stores all the code. Every change is a pull request that can be reviewed |
| **GitHub Actions (CI)** | The food inspector at the door | Runs all the tests automatically on every change. Red means it doesn't get in |
| **Playwright** | A mystery diner | A robot that clicks through the real site like a person would, to prove it works end to end |

## 6. How it's kept safe (Lesson 2, 6, and SECURITY.md)
- **SSRF protection:** our server can't be tricked into visiting private addresses. It checks the real number behind the name once, and connects to exactly that number.
- **Rate limiting:** 5 audits per hour per person, so nobody can abuse it. We store a scrambled version of the visitor's IP address, never the real one.
- **The database is locked:** only our server, with its secret key, can read or write. The secret key never reaches the browser.
- **Scraped content is treated as untrusted:** text from audited sites is shown as plain text and never run as code.
- **Security headers:** extra rules that tell browsers how to protect our pages.
- **Retention:** reports are deleted after 30 days.

## 7. How it was built: the part Spektra cares about most
The product was built by **directing AI agents**, using the exact workflow in the Spektra job ad:

1. **Spec first.** Before any code, a short plan (`specs/NN-name.md`) says what the feature does, how we'll know it works (acceptance criteria), the test cases, and what's out of scope. There are 15 specs.
2. **One branch and one pull request per feature.** Each PR description has five parts: what changed, why, how it was tested, risks, and a self-review.
3. **Tests that prove something.** Every test has a "Proves:" note, and every check is tested in both directions (broken fixture → exact issues; clean fixture → zero issues).
4. **CI must be green** before anything merges.
5. **The AI-mistakes log** (`AI-MISTAKES.md`, 30+ real entries) records every time the agent got something wrong. When a mistake repeats, a rule is added to **AGENTS.md**, the rulebook every agent reads first.
6. **Honesty rules:** no invented numbers. Lighthouse scores and audit results come only from real runs.

## 8. Real results (all measured, not made up)
- **Live at** ai-crawler-seven.vercel.app.
- **Agent Audit audited its own live site: 100/100, zero issues.**
- **Lighthouse on production, home page on mobile:** 98 performance, 100 accessibility, 100 best practices, 100 SEO.
- **Tests:** 172 unit and integration tests, plus end-to-end browser tests, all passing in CI.
- **21+ pull requests merged,** each through CI.

## 9. Your 30-second interview answer
> "I built Agent Audit, a SaaS that crawls a website and finds the mistakes AI coding agents commonly make, like missing SEO tags, bad alt text and broken links. It gives a score and a ready-to-paste fix prompt for each issue. I built it by directing Claude Code: I wrote a spec for each feature, had the agent implement it with tests, reviewed every pull request, and kept a log of the agent's mistakes. When a mistake repeated, I turned it into a rule in AGENTS.md. It's live on Vercel with a Supabase database, has SSRF protection and rate limiting, and scores 100/100 when it audits itself."

## 10. Map of the lessons
| Lesson | Covers step(s) above |
|---|---|
| 1. Website basics, colours, tests | §5 (design tokens, CI) |
| 2. Safe fetching (SSRF) | Step 3, §6 |
| 3. The crawler | Steps 4–6 |
| 4. The checks | Step 7 |
| 5. Score and fix prompts | Steps 8–9 |
| 6. Database and rate limits | Steps 2, 10 |
| 7. Report page and Playwright | Step 11 |
| 8. Design Check | §4 (Design Check) |
| 9. SEO and Lighthouse | §8 |
| 10. Going live on Vercel | §5 |
| 11. Working with AI agents | §7 |
| 12. Interview practice | §9 |
