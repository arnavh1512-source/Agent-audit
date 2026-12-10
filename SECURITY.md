# Security

Agent Audit fetches URLs that users type in. That makes it a target for **SSRF (Server-Side Request Forgery)**: tricking our server into requesting something the attacker can't reach directly, such as the server's own internal services, a private network, or the cloud metadata service (`169.254.169.254`), which can hand out credentials.

**Rule:** every request to a user-supplied URL goes through `src/lib/security/safe-fetch.ts`. Nothing else may call `fetch()` on a user-supplied URL (also a rule in AGENTS.md).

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
| 13 | Scraped content rendered as text, never as HTML (React escaping; no `dangerouslySetInnerHTML` on scraped data) | A malicious page injecting script into our report page (XSS) | `src/app/report/[id]/report-view.tsx` | `audit.spec.ts` › renders scraped text safely: a hostile title with `<img onerror>` and `<script>` appears as text and no script runs (deliberately broken in PR #10: rendering as HTML made it fail with `__xss = 1`) | ✅ |

## How we know the tests aren't just passing

For the two most important protections, the code was deliberately broken and the tests were run again (recorded in PR #3):
- **Pinning:** changing the lookup to resolve a second time before connecting makes "looks up DNS exactly once" fail.
- **Hop re-validation:** validating only the first URL makes "blocks a redirect to the metadata address" fail.

The classifier and validator tests also include **public addresses that must be allowed**. A guard that blocked everything would fail those, so the tests prove the guard chooses, rather than refusing everything.

## Storage

- Reports live in Supabase. **RLS is on with no policies, and table access is revoked from `anon` and `authenticated`**, so the publishable key can't read or write anything. Only the server, using the secret key (`import "server-only"`, never `NEXT_PUBLIC_`), can.
- Report IDs are 72 random bits (12 URL-safe characters). Knowing one ID gives no way to guess another. Anyone with a link can read that one report, by design, so reports contain only public information about public websites.
- Reports expire after 30 days (reads ignore expired rows).

## Known risks and limits

- **Client IP trust.** The rate limit reads `x-real-ip` / `x-forwarded-for`. On Vercel these are set by the platform. Behind another host, they can be spoofed unless a trusted proxy sets them.

- **Test-only escape hatch.** Playwright must crawl a local fixture server, which the guard blocks. `testOptionsFromEnv` enables loopback (and any port) only when `AGENT_AUDIT_TEST_ALLOW_LOOPBACK=1` **and** `VERCEL` is not set. A unit test proves it's ignored on Vercel. Even when on, private ranges and the metadata address stay blocked. Risk: someone self-hosting outside Vercel could set the flag by mistake. It's named loudly for that reason.
- **Attacks we haven't thought of.** The protections are layered so that one mistake isn't fatal, but there's no claim of completeness. Please report issues (see below).
- **Response charset.** Bodies are decoded as UTF-8. Pages in other encodings may show garbled text in reports. That's a correctness issue, not a security one.
- **No outbound proxy support.** Fine on Vercel. A deployment behind a corporate proxy would need changes, and those must keep the same checks.

## Reporting a vulnerability

Please open a private security advisory on the GitHub repository rather than a public issue. [PLACEHOLDER: contact email, if any]
