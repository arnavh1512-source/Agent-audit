# Spec 17: Security checks (V1)

## Plain-English goal
AI coding agents don't only forget SEO tags. They also ship **security mistakes**: an API key pasted into the page, no security headers, a login form that sends passwords over plain HTTP, scripts loaded over HTTP on an HTTPS page. Agent Audit should catch the ones a visitor's browser can see, explain them in plain English, and give a fix prompt, like every other check. Through the MCP server (spec 16), an agent can then audit and fix its own security mistakes.

## Assumptions (correct these before building)
1. **Passive only.** We only look at what we already download while crawling: each page's HTML and response headers. We do **not** probe for hidden files (`/.env`, `/.git/config`, admin pages) or try any attack. Probing other people's sites for leaked files would turn Agent Audit into a scanning tool anyone could point at a site they don't own. (See Open question 1.)
2. **Leaked secrets are never shown in full.** Reports are shareable links, so a found key is shown masked: the first 4 and last 4 characters only (for example `sk_l…9xQ2`).
3. **We only see what an anonymous visitor sees.** Secrets inside JavaScript bundle files, server code or logged-in pages are out of reach in V1. The report's "What it can't do" section says so.
4. **Same rules as every check:** checks are pure functions over parsed data; exact-match fixture tests in both directions; a catalog entry (title, explanation, instructions, verify) for each new check id.

## New checks
| Check id | Severity | Finds | Where we look |
|---|---|---|---|
| `secret-exposed` | critical | Known secret formats in the page source: Stripe live secret keys, OpenAI/Anthropic keys, AWS access key ids, GitHub tokens, Slack tokens, private key blocks, and Supabase **service_role** JWTs | HTML, including inline scripts |
| `mixed-content` | warning | An HTTPS page loading scripts, styles, images, iframes or media over `http://` | HTML |
| `insecure-form` | critical | A password field on an HTTP page, or any form on an HTTPS page that submits to `http://` | HTML |
| `csp-missing` | warning | No `Content-Security-Policy` header | Start page headers |
| `hsts-missing` | warning | HTTPS site without `Strict-Transport-Security` | Start page headers |
| `clickjacking-unprotected` | warning | Neither `X-Frame-Options` nor a CSP `frame-ancestors` directive | Start page headers |
| `nosniff-missing` | info | No `X-Content-Type-Options: nosniff` | Start page headers |
| `cookie-insecure` | warning | A cookie set on HTTPS without `Secure` (name shown, value never shown) | Start page headers |
| `server-version-exposed` | info | `Server` or `X-Powered-By` header revealing a version number (for example `nginx/1.18.0`, `PHP/7.4`) | Start page headers |

Header checks run once, on the start page, because most sites send the same headers everywhere (one issue, not 30 copies).

## Requirements
1. **Parsing:** `parsePage` also collects insecure resource URLs, insecure forms, password-on-HTTP, and secret matches (masked at the moment they're found; the raw value is never stored or returned). The crawler passes the start page's response headers to the site checks.
2. **Checks:** a new `src/lib/checks/security.ts` with pure functions, wired into the existing page and site check runs.
3. **Catalog:** 9 entries with plain-English explanations and fix prompts. The secret fix prompt says to **revoke and rotate the key first** (it's already public), then remove it from client code and move it server-side.
4. **Score:** the new issues count through the existing scoring rules (same caps), so one missing header can't sink a site.
5. **The landing page's "What it looks for" list** gains a short "Security" group, and the "What it can't do" section mentions the anonymous-visitor limit.
6. **Our own site must pass:** the self-audit e2e test (dogfood) must still show no critical or warning issues.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | New fixture page with each secret format (fake but valid-looking keys) → exactly one `secret-exposed` issue per secret, details masked, and **the full key appears nowhere** in the issues or report JSON | Secrets are found and never leaked by us |
| T2 | Look-alike strings (`sk_test_…`, a Stripe **publishable** key, a Supabase **anon** JWT, the word "secret") → no issues | No false alarms on values that are meant to be public |
| T3 | Mixed content: an HTTPS page with an `http://` script and image → exactly those two URLs; protocol-relative and https resources → none | Exact matching, both directions |
| T4 | Forms: password field on an HTTP page → issue; HTTPS form posting to `http://` → issue; HTTPS form posting to a relative URL → none | Exact matching, both directions |
| T5 | Header checks on a header set missing everything → exactly the 6 header issues; a complete header set → none; HTTP site → no `hsts-missing` (it can't apply) | Each header rule, both directions |
| T6 | Cookie without `Secure` on HTTPS → issue naming the cookie, **not** its value; cookie with `Secure` → none | Cookie rule without leaking cookie values |
| T7 | `clean` fixture site (served with good headers through `_config.json`) → still zero issues apart from the existing plain-HTTP one | Clean stays clean |
| T8 | `faulty` fixture site → the existing exact issue list plus the new header issues, nothing else | Integration with the real pipeline |
| T9 | The catalog test (every check id has an entry) passes for all 9 new ids | No check ships without an explanation and fix prompt |
| T10 | e2e dogfood: auditing our own built site still has no critical or warning issues | We follow our own advice |
| T11 | Break-it check (manual, in the PR): disable masking → T1 goes red | T1 can actually fail |

## Commands
```
npm run lint && npm run typecheck && npm test && npm run test:e2e -- --trace off
```

## Boundaries
- **Always:** mask secrets at the point of detection; name cookies but never print values; exact-match tests.
- **Ask first:** any request we don't already make (probing paths, fetching JS bundles); new dependencies.
- **Never:** store, log or return a full secret or cookie value; send any attack payload; follow links off the audited site.

## Out of scope (deferred to V2)
- **Scanning same-site JavaScript bundles** for secrets: more requests per audit and bigger downloads.
- **Probing for exposed files** (`/.env`, `/.git/`, backups, source maps): see Open question 1.
- **TLS checks** (certificate expiry, old protocols): need a different kind of connection.
- **Outdated library versions with known vulnerabilities:** needs a vulnerability database.
- **CSP quality** (for example flagging `unsafe-inline`): V1 only checks that a CSP exists.

## Open questions
1. **Probing for exposed files** (`/.env`, `/.git/config`): very common AI-agent mistakes, but checking them means requesting sensitive paths on sites the user may not own. I recommend **no for V1**. If wanted later, only with proof of ownership (for example a verification file).
2. **Severity of `csp-missing`:** warning (recommended: very common, and it matters) or info (gentler on small static sites)?
