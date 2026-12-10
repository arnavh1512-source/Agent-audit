# Spec 22: See sites built with JavaScript (browser rendering)

## Plain-English goal
4 of Arnav's 5 real sites showed "1 page audited": they're built in the browser with JavaScript, so the HTML our crawler reads is an empty shell with no links. Agent Audit should load such sites in a **real browser**, see what a visitor sees (titles, headings, links, images), and audit that.

## The hard part: safety
A real browser runs the audited site's own JavaScript, which **we don't control**. A hostile page could:
- make the browser call private addresses (SSRF);
- open WebSockets or WebRTC connections that bypass our checks;
- or, at worst, exploit a browser bug.

So the browser must be both **isolated** and **network-restricted**.

### Options
| | A. Browser inside our Vercel function | B. Browser inside a Vercel Sandbox (recommended) |
|---|---|---|
| Isolation | Same machine as our server, which holds the Supabase secret key | A separate, throwaway micro-VM with none of our secrets |
| Network control | Intercept every browser request and send it through `safeFetch`; block WebSockets and WebRTC; proxy everything else to nowhere | A sandbox network policy that allows **only** the audited site's host, plus the same per-request checks |
| Speed | Faster (no VM start) | Slower (a few seconds to start; a prepared snapshot keeps it reasonable) |
| Cost on Hobby | Function time | Free within Hobby's Sandbox allowance (5 Active CPU-hours and 5,000 sandboxes a month). When it runs out, rendering **pauses instead of charging**, and audits fall back to today's HTML-only mode |
| New dependencies | `playwright-core` plus a serverless Chromium build | `@vercel/sandbox` (and Playwright inside the sandbox) |

**Recommendation: B.** Running other people's code next to our secrets is the riskiest thing this project could do. Isolating it is worth a few seconds per audit.

## Requirements (V1)
1. **When to render:**
   - Only when the HTML crawl finds a **probably-browser-built** site (spec 21's `likelyClientRendered`), or the user ticks "Render JavaScript".
   - Normal server-rendered sites stay on the fast path.
2. **What renders:**
   - The start page, then up to **10** same-site pages discovered from the rendered links (the same robots.txt rules and politeness).
   - Each page waits until the network is idle (max 10 s per page). The whole rendering budget is **60 s**.
3. **Network:**
   - The sandbox allows outbound traffic **only** to the audited site's host.
   - Every browser request is also checked inside the sandbox (same-site, http(s) only, no private IPs).
   - WebSockets, service workers, downloads and WebRTC are disabled.
   - Images, fonts and media aren't loaded (not needed for the checks).
4. **Output:** the rendered HTML of each page goes through the **same** `parsePage` and checks as today. The report says "rendered with a browser" and lists rendered pages in the coverage box.
5. **Fallback:** if rendering is unavailable (quota paused, timeout, error), the audit still finishes in HTML-only mode, and the coverage box says rendering didn't happen and why.
6. **Secrets:** the sandbox gets no environment variables and no credentials. It's created per audit and destroyed afterwards.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | The `spa` fixture (a shell that renders a title, an h1 and two links with JS) rendered with local Playwright → 3 pages audited; the issues come from the rendered content | Browser-built sites are audited properly |
| T2 | A fixture whose JS calls `fetch("http://127.0.0.1:…/private")`, `169.254.169.254` and a WebSocket → none of those requests leave the browser (request log and interception log) | A hostile page can't reach private addresses |
| T3 | A fixture whose JS fetches an off-site host → blocked | No relay to third parties |
| T4 | A server-rendered site (`clean`) → never rendered (fast path), same results as today | No slowdown and no change for normal sites |
| T5 | Renderer unavailable or timing out → the audit completes in HTML-only mode, and coverage explains why | Fail safe, never fail closed |
| T6 | Integration against a real Vercel Sandbox (manual, recorded in the PR with date and timings) | It works on the real platform, not just locally |
| T7 | Break it (manual): disable request interception → T2 goes red | T2 can fail |

## Out of scope (V2)
- Rendering every site, or more than 10 rendered pages.
- Screenshots and visual checks.
- Core Web Vitals.

## Open questions for Arnav
1. **Option B (Vercel Sandbox, isolated, free within Hobby's allowance)** or A (faster, but runs other sites' code next to our secrets)?
2. **Two new dependencies** (`@vercel/sandbox`, and Playwright inside the sandbox). OK?
