# Spec 02: SSRF-safe fetcher

## Plain-English goal
Our server visits websites that users type in. This module is the **only** way the app is allowed to do that, and it makes sure our server can never be tricked into visiting private places: its own internal programs, private networks, or the cloud's secret-key address.

## Requirements
`safeFetch(url, options)` in `src/lib/security/safe-fetch.ts`:

1. **Scheme:** only `http:` and `https:`. Anything else is blocked (`file:`, `ftp:`, `data:`, `javascript:` …).
2. **No credentials** in the URL (`http://user:pass@host`) → blocked.
3. **Ports:** only the defaults for the scheme (80 for http, 443 for https). Any other port → blocked.
4. **Every resolved IP address must be public.** An address is public only if `ipaddr.js` classifies it as `unicast` (after unwrapping IPv4-mapped IPv6). If a hostname resolves to several addresses and **any** is non-public, block. That covers loopback, private, link-local (including `169.254.169.254`), CGNAT, unspecified, broadcast, multicast, reserved, unique-local, 6to4, Teredo and NAT64.
5. **IP literals** (`http://127.0.0.1`, `http://[::1]`, `http://2130706433`) are checked before connecting, because Node does not run a DNS lookup for them.
6. **Pinning (anti DNS-rebinding):** the DNS lookup happens exactly once per connection, inside the connection's own `lookup` hook. The address that was checked is the address the socket connects to. There is no separate "check first, connect later" lookup.
7. **Redirects** are followed manually: at most 5 hops. **Every hop is re-validated** (rules 1–6). A URL that repeats → `redirect_loop` error. More than 5 → `too_many_redirects`. Each hop (URL and status) is recorded for the redirect-chain check.
8. **Timeout:** 8 s per request by default, covering headers and body.
9. **Size cap:** stop reading the body after 2 MB (default) and mark `truncated: true`.
10. **Content types:** read the body only for `text/html`, `application/xhtml+xml`, `text/plain` and XML types. Other types (images, PDFs) return an empty body.
11. **User agent:** every request sends `AgentAuditBot/0.1 (+[PLACEHOLDER: production URL]/bot)`.
12. **Test-only loopback:** options `allowLoopback` and `allowAnyPort` exist only so tests can hit a local fixture server. Even with `allowLoopback`, only `127.0.0.0/8` and `::1` are allowed: private ranges and `169.254.169.254` stay blocked. `testOptionsFromEnv(env)` enables them only when `AGENT_AUDIT_TEST_ALLOW_LOOPBACK=1` **and** `VERCEL` is not set.
13. Errors are typed: `SafeFetchError` with `code` ∈ `blocked | timeout | redirect_loop | too_many_redirects | network`, a human-readable `reason`, and the redirects so far.

## Acceptance criteria
- [ ] Every attack URL in the test table is blocked, with a reason.
- [ ] Normal public URLs pass validation (the "patient test").
- [ ] A public URL redirecting to a private address is blocked **at the hop**.
- [ ] The resolver is called exactly once per connection, and the socket connects to the address it returned.
- [ ] SECURITY.md documents each protection: the attack, the defence, and the test that proves it.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | IP table: loopback, private, link-local, CGNAT, mapped, 6to4, Teredo, NAT64 → blocked; `8.8.8.8`, `1.1.1.1`, `2606:4700:4700::1111` → public | The classifier blocks every dangerous range **and** isn't blocking everything |
| T2 | URL table: `file:`, credentials, ports, decimal/hex/short IPv4, `[::1]`, `[::ffff:127.0.0.1]`, metadata IP → blocked | Disguised addresses are caught after URL normalisation |
| T3 | `https://example.com`, `http://example.com:80/x` → allowed | Patient test for the validator |
| T4 | Fetch a fixture page: 200, body returned, server saw our user agent | Normal fetching works and identifies itself |
| T5 | `/r1 → /r2 → /ok`: 2 hops recorded | The redirect chain is followed and recorded |
| T6 | Redirect loop / 6 redirects | Loops and long chains end with the right error |
| T7 | Redirect to `http://169.254.169.254/` and to a hostname resolving to `10.0.0.5` | Every hop is re-checked; allowLoopback doesn't open other ranges |
| T8 | Resolver returns `[public, private]` | One bad address blocks the whole host |
| T9 | Resolver answers differently on each call; the fetch succeeds with exactly 1 call | Pinning: no second lookup that rebinding could exploit |
| T10 | Slow server → `timeout`; 3 MB body with a 1 MB cap → truncated; PNG → empty body | Resource limits hold |
| T11 | `testOptionsFromEnv` with and without `VERCEL` | The test escape hatch can't switch on in a Vercel deployment |

## Out of scope
robots.txt, crawling and rate limiting (milestones 3 and 7). Outbound proxies.
