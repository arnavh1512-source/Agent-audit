# Spec 18: GitHub Action (V1)

## Plain-English goal
Run Agent Audit **automatically on every pull request** (or after every deploy) and fail the check when a change introduces problems at or above a chosen severity, for example a leaked API key or a `noindex` left on. Teams catch AI-agent mistakes before they merge, without anyone opening the website.

```yaml
- uses: arnavh1512-source/Agent-audit@v1
  with:
    url: https://my-site.example
    fail-on: critical   # critical | warning | never
```

## Assumptions
1. **A JavaScript action in this repo** (`action.yml` at the root, `runs.using: node24`, script `action/run.mjs`), using the Node runtime GitHub provides. No new dependencies. (Built as a JavaScript action instead of a composite one: inputs arrive as `INPUT_*` variables without extra wiring.)
2. **It calls the live MCP endpoint** (`POST /api/mcp`, tool `audit_site`, JSON-RPC over plain `fetch`). It reuses the pipeline, SSRF guard and limits from spec 16. I checked on 2026-12-10 that the endpoint accepts non-browser requests in production.
3. **Rate limit:** the same 5 audits per hour per IP. GitHub's runners share IPs, so a busy period can hit the limit. The action reports that clearly, and it fails only if `fail-on-error: true` (default `false`: a rate limit or outage is a warning, not a red build).
4. **Vercel preview deployments are login-protected by default,** so V1 documents auditing production or a public preview URL. Bypass headers aren't supported.

## Requirements
1. **Inputs:**
   - `url` (required).
   - `fail-on` (`critical` default | `warning` | `never`).
   - `server` (default `https://ai-crawler-seven.vercel.app`).
   - `fail-on-error` (`false` default).
2. **Outputs:** `score`, `report-url`, `critical`, `warnings`.
3. **Job summary** (`$GITHUB_STEP_SUMMARY`): the score, band, counts and a table of issue titles with severity and affected count, plus the full report link. Website text is escaped so it can't inject Markdown or HTML into the summary.
4. **Exit code:** 1 if any issue is at or above `fail-on`; 0 otherwise. Errors follow `fail-on-error`.
5. **Dogfood workflow** `.github/workflows/agent-audit.yml`: on a manual run or after a production deployment succeeds (`deployment_status`), audit `https://ai-crawler-seven.vercel.app` with `fail-on: warning`.
6. **README section** "Use it in GitHub Actions", with a copy-paste workflow.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | The action's core function against the real MCP route (fetch shim) on the faulty fixture with `fail-on: critical` → exit 1, outputs match the report | End to end through real MCP, and it fails the build on critical issues |
| T2 | Clean fixture → exit 0 with `fail-on: warning` | No false failures |
| T3 | `fail-on: never` on the faulty fixture → exit 0, summary still written | The threshold logic is respected |
| T4 | Server returns a rate-limit error → exit 0 plus a warning by default; exit 1 with `fail-on-error: true` | Outages don't break builds unless asked |
| T5 | An issue title or detail containing `<img onerror>` and `|` → appears escaped in the summary | Website text can't inject into the job summary |
| T6 | Break it (manual, in the PR): flip the threshold comparison → T1 or T3 goes red | The tests can fail |

## Out of scope (V2)
- Publishing to GitHub Marketplace and creating the `v1` tag (an outward action: Arnav decides).
- Commenting on the pull request; diffing against the last run; Vercel preview protection bypass.
