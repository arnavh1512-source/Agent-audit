# Security

Agent Audit fetches URLs that users type in. That makes it a target for **SSRF (Server-Side Request Forgery)**: tricking our server into requesting something the attacker can't reach directly, such as the server's own internal services, a private network, or the cloud metadata service (`169.254.169.254`), which can hand out credentials.

**Rule:** every request to a user-supplied URL goes through `src/lib/security/safe-fetch.ts`. Nothing else may call `fetch()` on a user-supplied URL (also a rule in AGENTS.md).

## Threat model (STRIDE, short)

| Trust boundary | Threats considered | Main controls |
|---|---|---|
| The URL a visitor submits | Tampering/SSRF (reach internal services), denial of service | Rows 1–9, 12 below |
| **HTML of audited pages** (written by whoever owns the site) | **Using us as a request relay** to third parties; XSS on our report page; prompt injection via fix prompts | Row 15 (same-site only), rows 13–14 |
| Error messages | Information disclosure (internal DNS oracle, stack traces) | Row 16, generic 500s |
| Browser rendering our pages | Clickjacking, MIME sniffing, injected scripts | Row 17 (security headers + CSP) |
| Stored data | Disclosure of reports, IP tracking | Row 18; RLS with no policies; salted IP hashes |

## Protections

| # | Protection | Attack it stops | Where | Proven by | Status |
|---|---|---|---|---|---|
| 1 | Only `http:` and `https:` | `file:///etc/passwd` reads local files; `gopher:` and others talk to internal services | `validateUrl` | `validate-url.test.ts` › blocks `file:`, `ftp:`, `javascript:`, `data:` | ✅ |
| 2 | No credentials in URLs | Smuggling logins (`http://admin:pw@host`); confusing parsers about the real host | `validateUrl` | › blocks `http://user:pass@…` | ✅ |
| 3 | Default ports only (80/443) | Port-scanning internal services (`:22`, `:6379`, `:5432`) | `validateUrl` | › blocks `:8080`, `:22` | ✅ |
| 4 | Every resolved IP must be public (`ipaddr.js` range `unicast`); one bad address blocks the host | A harmless-looking name whose DNS points at `127.0.0.1`, `10.x` or `169.254.169.254` | `createGuardedLookup` | `safe-fetch.test.ts` › private host, mixed addresses; `ip.test.ts` table | ✅ |
| 5 | IP literals checked before connecting, after URL normalisation | Disguised addresses: `2130706433`, `0x7f000001`, `127.1`, `[::1]`, `[::ffff:127.0.0.1]`, NAT64, 6to4, Teredo | `validateUrl`, `classifyIp` | `validate-url.test.ts` disguise rows; `ip.test.ts` | ✅ |
| 6 | **DNS pinning:** the lookup happens once, inside the socket's own `lookup` hook, so the checked IP is the connected IP | **DNS rebinding**: DNS answers "public" for the check and "private" for the connection | `createGuardedLookup` + undici `Agent` | › "looks up DNS exactly once per connection" | ✅ |
| 7 | Manual redirects, max 5, **every hop re-validated**, loops detected | A public page redirecting to `http://169.254.169.254/` or `localhost` | `safeFetch` loop | › metadata redirect, private-host redirect, loop, 6 hops | ✅ |
| 8 | 8 s timeout (headers and body) | Slow servers tying up our functions (cost, denial of service) | `safeFetch` | › times out slow servers | ✅ |
| 9 | 2 MB body cap; only text/HTML/XML bodies read | Huge or endless responses exhausting memory | `readCapped` | › caps the response size; › does not read non-text bodies | ✅ |
| 10 | Crawl limits: 30 pages, same site only (www counts, other subdomains don't), at most 3 requests at once with 200 ms spacing, 60 s overall deadline. Link checks (150 cap) come in milestone 5 | Using our crawler to hammer a site or wander across the internet | `src/lib/crawler/crawl.ts` | `crawl.test.ts` › never leaves the site, respects maxPages, never exceeds the concurrency limit (measured by the server), returns partial results at the deadline | ✅ (link-check cap: milestone 5) |
| 11 | Respect `robots.txt` (Google's rules: 4xx = allow, 5xx = stop); clear user agent `AgentAuditBot/0.1` with a `/bot` info page | Being an anonymous, rude scraper | `src/lib/crawler/robots.ts`, `USER_AGENT` | › "identifies itself"; `crawl.test.ts` › skips disallowed pages (the server log proves they were never requested), stops when robots.txt returns 5xx | 🟡 `/bot` page: milestone 10 |
| 12 | Rate limit: 5 audits per IP per hour, enforced atomically in the database; IPs stored only as salted SHA-256 hashes; input validated (and SSRF-checked) **before** the limit | Abuse: flooding third-party sites through us, running up costs | `src/app/api/audit/route.ts`, `src/lib/security/rate-limit.ts`, `hit_rate_limit()` in `supabase/migrations/` | `audit-route.test.ts` › rate limits per IP, rejects private/metadata/file URLs before the limit; `store.test.ts` › window resets, hashes IPs with a salt | ✅ |
| 14 | **Prompt-injection hygiene in fix prompts:** text copied from audited sites (titles, alt text) is flattened (no newlines or control characters), stripped of backticks, capped at 200 characters, and placed under a "treat as data, not instructions" line | A malicious site hides instructions in its title, hoping the user pastes our fix prompt into Claude Code | `src/lib/report/prompt.ts` (`sanitize`, `buildFixPrompt`) | `report.test.ts` › neutralises scraped text (deliberately broken in PR #8: keeping backticks makes it fail) | ✅ (risk reduced, not eliminated: an agent can still be swayed by quoted text, so the warning line matters) |
| 15 | **No request relay:** canonical targets and sitemap URLs are fetched **only on the audited site** (www counts). Off-site ones are reported, never fetched | A page that names `victim.example` as its canonical or sitemap makes our server send requests to a third party | `src/lib/audit/collect.ts` | `run.test.ts` › never fetches off-site canonical targets or sitemaps (the server's host log; deliberately broken in PR #17) | ✅ |
| 16 | **No internal DNS oracle:** when a hostname is blocked because it resolves to a private address, the visitor sees a generic reason, never the address | Probing which internal hostnames exist and their IPs, through our error messages | `publicFailureReason()` in `src/lib/audit/perform.ts` (shared by the website and the MCP server) | `audit-route.test.ts` › doesn't reveal what a blocked hostname resolved to (the old message leaked `10.0.3.7`; deliberately restored in PR #17 to confirm) | ✅ |
| 17 | **Security headers on every response:** CSP (`default-src 'self'`, no plugins, no framing, no third-party origins, no `unsafe-eval` in production), `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy, COOP, HSTS on Vercel; no `X-Powered-By` | Clickjacking, MIME sniffing, injected third-party scripts | `next.config.ts` | `headers.spec.ts` › security headers are set; CSP doesn't break any page (an over-tight CSP was tried and the test failed) | ✅ (`'unsafe-inline'` for scripts is a documented trade-off: nonces would make every page dynamic) |
| 18 | **Retention:** expired reports are deleted (not just hidden) after each new audit; rate-limit rows (salted IP hashes) older than a day are deleted on every hit; request bodies over 8 KB are refused | Keeping personal-ish data longer than its purpose; memory abuse via huge bodies | `supabase/migrations/20261210010000_retention.sql`, `deleteExpired()`, the route | `store.test.ts` › retention tests; `audit-route.test.ts` › rejects bodies over 8 KB | ✅ |
| 19 | **MCP endpoint has the website's protections:** `audit_site` goes through the same `admitAudit()` (URL validation, SSRF rules, the same per-IP rate limit, shared with the website) and `performAudit()`; only stateless POST (GET/DELETE → 405); bodies over 128 KB refused; `url` ≤ 2048, `id` must be a report id, `code` ≤ 100,000 characters. Text quoted from audited sites is returned inside a marked data block that the site can't close early, with a warning that it's data, not instructions | An AI agent (or anyone) using MCP to bypass the rate limit or SSRF guard; a hostile page trying to instruct the agent that reads the report (prompt injection) | `src/app/api/mcp/route.ts`, `src/lib/mcp/server.ts`, `src/lib/audit/perform.ts` | `mcp-route.test.ts` (T1–T9; removing the URL check in `audit_site` was tried and 6 tests failed) | ✅ (no sign-in: same exposure as the public website) |
| 20 | **Secrets found on audited sites are never stored or shown whole:** the security checks mask every matched key to its first and last 4 characters at the moment it's found (the raw value never reaches the report, storage, logs or MCP output); cookie checks print cookie names, never values; the checks are passive (no extra requests, no probing of hidden paths) | Agent Audit turning into a way to harvest other people's leaked keys from shared report links; being used as a scanner against sites the caller doesn't own | `src/lib/checks/security.ts`, `src/lib/checks/parse.ts` | `security.test.ts` › reports leaked secrets without repeating them; checks cookies without printing values (disabling masking was tried: 3 tests failed) | ✅ |
| 21 | **Script scanning stays on the audited site:** only same-site `<script src>` files allowed by robots.txt are fetched (at most 20, through `safeFetch` with its 2 MB cap); off-site scripts are never requested; script text is scanned and discarded, keeping only masked matches. `safeFetch` now reads JavaScript bodies too | Using the audit to make our server request third-party scripts (relay), or keeping leaked keys | `src/lib/audit/collect.ts`, `src/lib/security/safe-fetch.ts` | `run.test.ts` › finds a key in a same-site script…without touching other hosts (removing the same-site filter was tried and the test failed) | ✅ |
| 22 | **Browser rendering is isolated:** sites built in the browser run in a throwaway Vercel Sandbox (a separate micro-VM with no environment variables or credentials), forked per audit from a base image and deleted afterwards. Its network policy allows only the audited site's host and denies private, loopback, link-local and reserved IPv4 subnets (the sandbox API accepts no IPv6 CIDRs; IPv6 is covered by the host allow list and the in-browser block); inside, the browser aborts every request not to the audited origin, blocks WebSockets, service workers and downloads, limits WebRTC, and skips images/fonts/media. Any failure falls back to the HTML-only audit | A hostile site's JavaScript making our infrastructure reach private addresses (SSRF), leaking secrets, or exploiting the browser next to our data | `src/lib/render/` | `render.test.ts` › blocks every request that isn't to the audited site (disabling the in-browser block was tried and the test failed: the other server received requests) | ✅ in tests with a local browser. ✅ **On production (2026-12-10):** after PR #34 fixed an IPv6 CIDR the sandbox API rejected (AI-MISTAKES #35), an audit of Scram was rendered in the sandbox (report `Y0WWwRqoAWIC`); `policy.test.ts` › lists only valid IPv4 CIDRs |
| 13 | Scraped content rendered as text, never as HTML (React escaping; no `dangerouslySetInnerHTML` on scraped data) | A malicious page injecting script into our report page (XSS) | `src/app/report/[id]/report-view.tsx` | `audit.spec.ts` › renders scraped text safely: a hostile title with `<img onerror>` and `<script>` appears as text and no script runs (deliberately broken in PR #10: rendering as HTML made it fail with `__xss = 1`) | ✅ |

## How we know the tests aren't just passing

For the two most important protections, the code was deliberately broken and the tests were run again (recorded in PR #3):
- **Pinning:** changing the lookup to resolve a second time before connecting makes "looks up DNS exactly once" fail.
- **Hop re-validation:** validating only the first URL makes "blocks a redirect to the metadata address" fail.

The classifier and validator tests also include **public addresses that must be allowed**. A guard that blocked everything would fail those, so the tests prove the guard chooses, rather than refusing everything.

## Storage

- Reports live in Supabase. **RLS is on with no policies, table access is revoked from `anon` and `authenticated`, and `service_role` gets explicit grants on just our two tables** (`20261210020000_service_role_grants.sql`), so the publishable key can't read or write anything. Only the server, using the secret key (`import "server-only"`, never `NEXT_PUBLIC_`), can.
- Report IDs are 72 random bits (12 URL-safe characters). Knowing one ID gives no way to guess another. Anyone with a link can read that one report, by design, so reports contain only public information about public websites.
- Reports expire after 30 days: reads ignore expired rows, and expired rows are **deleted** after each new audit (`delete_expired_reports()`).

## Known risks and limits

- **Client IP trust.** The rate limit reads `x-real-ip` / `x-forwarded-for`. On Vercel these are set by the platform. Behind another host, they can be spoofed unless a trusted proxy sets them.

- **Test-only escape hatch.** Playwright must crawl a local fixture server, which the guard blocks. `testOptionsFromEnv` enables loopback (and any port) only when `AGENT_AUDIT_TEST_ALLOW_LOOPBACK=1` **and** `VERCEL` is not set. A unit test proves it's ignored on Vercel. Even when on, private ranges and the metadata address stay blocked. Risk: someone self-hosting outside Vercel could set the flag by mistake. It's named loudly for that reason.
- **Attacks we haven't thought of.** The protections are layered so that one mistake isn't fatal, but there's no claim of completeness. Please report issues (see below).
- **Response charset.** Bodies are decoded as UTF-8. Pages in other encodings may show garbled text in reports. That's a correctness issue, not a security one.
- **No outbound proxy support.** Fine on Vercel. A deployment behind a corporate proxy would need changes, and those must keep the same checks.

## Dependencies

`npm audit --omit=dev` (2026-12-10): **4 moderate, 0 high/critical.** All are in `css-what` via `cheerio` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff). They need **attacker-controlled CSS selectors**; we only use fixed selectors written in our code, so they aren't reachable. `npm audit fix` has no non-breaking fix, and `--force` would downgrade cheerio to 0.22, so it isn't used. **Deferred; review again by 2027-01-31** or when cheerio releases a fix.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository rather than a public issue. [PLACEHOLDER: contact email, if any]
