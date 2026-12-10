# Spec 07: Report storage, audit API and rate limiting

## Plain-English goal
When someone clicks "Audit", the website calls our API. The API checks the URL, makes sure that visitor hasn't run too many audits, runs the audit, saves the report with an unguessable ID, and returns that ID. The report page (milestone 8) loads the report by its ID, so the link can be shared.

## Requirements
1. **Storage interface** (`src/lib/db/store.ts`): `saveReport`, `getReport`, `hitRateLimit`.
   - **Supabase implementation** (`supabase.ts`): talks to Supabase's REST API with the **secret key, server-side only** (`import "server-only"`). Used when `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set.
   - **Memory implementation** (`memory.ts`): for local development and tests only. Reports vanish on restart.
   - With no Supabase settings **on Vercel**, the API refuses to run (503 "storage not configured") rather than silently losing reports.
2. **SQL migration** (`supabase/migrations/…_reports.sql`): `reports` table (id, target_url, final_url, score, pages_audited, report JSON, created_at, `expires_at` = +30 days); `rate_limits` table; an atomic `hit_rate_limit()` function (one `INSERT … ON CONFLICT` statement, so two simultaneous requests can't both slip through). RLS is enabled with **no policies**, and table access is revoked from `anon`/`authenticated`, so only the server's secret key can read or write. The public (publishable) key can't.
3. **Report IDs:** 12 characters, URL-safe, from 9 random bytes (72 bits), so links can't be guessed or enumerated.
4. **Rate limit:** 5 audits per visitor per hour. The visitor key is a **salted SHA-256 of the IP**; raw IPs are never stored. The IP comes from `x-real-ip`, else the first `x-forwarded-for` entry (Vercel sets both and overwrites client-supplied values). The salt comes from `RATE_LIMIT_SALT` (required on Vercel).
5. **`POST /api/audit`** with body `{ "url": string }`:
   1. Validate with zod: a string, 1–2048 characters. A missing scheme gets `https://` added. Then `validateUrl` (the SSRF rules). Bad input → **400** with the reason. Validation happens **before** the rate limit, so typos don't use up the quota.
   2. Rate limit → **429** with a `Retry-After` header.
   3. `runAudit`. If the start page can't be fetched → **422** with a plain reason.
   4. Build the report, save it, return **201** `{ id }`.
   5. Unexpected errors → **500** with a generic message (no stack traces leak).
6. `getReport(id)` rejects malformed IDs without querying, and never returns expired reports.

## Acceptance criteria
- [ ] The API test runs a real audit against the fixture server and returns an ID whose report loads.
- [ ] The 6th request from one IP within an hour gets 429. A different IP still works.
- [ ] Private/loopback URLs get 400 with the SSRF reason, before any rate-limit use.
- [ ] The Supabase adapter sends the secret key only in headers, to the configured project URL, and uses the RPC for rate limiting.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | POST fixture URL → 201 `{id}` → `getReport(id)` has score and groups | The whole flow works end to end, in-process |
| T2 | 6 requests from the same IP → five 201s, then 429 with Retry-After; another IP → 201 | The limit is per visitor and enforced |
| T3 | `http://127.0.0.1/`, `file:///etc/passwd`, `{}`, 3,000-character URL → 400; quota untouched | Validation runs first and blocks SSRF |
| T4 | `example.com` without a scheme is normalised to `https://example.com/` | Friendly input handling |
| T5 | Memory limiter: window resets after an hour (injected clock) | Window logic |
| T6 | IP hashing: same IP + salt → same key; key ≠ raw IP; different salt → different key | Privacy: raw IPs aren't stored |
| T7 | Supabase adapter with a fake fetch: correct URLs, headers, RPC body; malformed ID → no request | Adapter contract (the real database is verified once keys are configured) |
| T8 | On Vercel without Supabase settings → 503 | No silent data loss in production |

## Out of scope
The UI (milestone 8). Deleting expired rows on a schedule (a later Vercel Schedule / pg_cron job; reads already ignore expired rows).
