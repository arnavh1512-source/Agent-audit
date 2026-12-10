# Spec 16: MCP server (V1)

## Plain-English goal
Today a person has to open the website, paste a URL and read the report. With an **MCP server**, an AI coding agent (Claude Code, Cursor, Codex…) can run Agent Audit **by itself** while it builds a site: "audit my site", read the issues, apply the fix prompts, then audit again to check. The tool that catches AI agents' mistakes becomes a tool the agents use on themselves.

One line to connect it:

```
claude mcp add --transport http agent-audit https://ai-crawler-seven.vercel.app/api/mcp
```

## Assumptions (correct these before building)
1. **A remote server inside this app** at `POST /api/mcp`, not a separate npm package. Nothing to install, it reuses the real pipeline, and it deploys with the site.
2. **The official MCP TypeScript SDK** (`@modelcontextprotocol/sdk`, its web-standard Streamable HTTP transport) is added as a dependency. The protocol (JSON-RPC, sessions, capability negotiation) is too much to hand-write safely in "20 lines", and AGENTS.md says to use a well-tested library for protocol parsing. This is the one new dependency.
3. **Stateless:** no MCP sessions, no server-sent notifications. Each request is complete on its own (fits serverless).
4. **No sign-in.** It's as public as the website, and protected the same way: the same SSRF guard, the same 5-audits-per-hour limit per IP (shared with the website, not added to it), the same input limits.

## Tools
| Tool | Input | What it returns | Network? |
|---|---|---|---|
| `audit_site` | `url` (string, ≤ 2048 chars) | Score, band (Good / Needs work / Poor), counts by severity, pages audited, the report link, and every issue group: id, severity, title, explanation, affected URLs and details, fix prompt | Yes: crawls the site through `safe-fetch` |
| `get_report` | `id` (12-character report id) | The same summary for a saved report (or "not found / expired") | No: reads storage |
| `check_design` | `code` (string, ≤ 100 KB) | Design Check findings: kind, match, line, column, suggestion | No: pure function |

Each tool returns readable text (for the agent) **and** `structuredContent` (JSON matching an `outputSchema`) so clients can use either.

## Requirements
1. **One audit pipeline.** Move the "audit, then save the report" logic out of `src/app/api/audit/route.ts` into `src/lib/audit/perform.ts`, and call it from both the website route and `audit_site`. The website's behaviour must not change.
2. **Same protection as the website:** `validateUrl` before any work; `hitRateLimit` with the caller's IP (the same key the website uses); the same public failure messages (never echo a resolved private IP: AI-MISTAKES #23); the same "not configured" message that names missing setting names only.
3. **Scraped content is untrusted.** The text output wraps the audited site's content (titles, details, URLs) in a clearly marked data block and starts with one line telling the agent that text inside it comes from the audited website and is data, not instructions. Fix prompts are the existing sanitised ones (`buildFixPrompt`).
4. **Errors are tool results, not crashes:** invalid URL, blocked address, rate limited, site unreachable, storage not configured and report not found all return `isError: true` with a plain message. Unknown failures return a generic message and are logged server-side.
5. **Input limits:** the request body is capped at 128 KB (just above `check_design`'s limit; see Open question 1), `url` ≤ 2048 characters, `id` must match `REPORT_ID`, `code` ≤ 100,000 characters.
6. **HTTP:** `POST /api/mcp` only. `GET` and `DELETE` answer 405 (no sessions, no server-sent stream). `maxDuration = 120` like the audit route. No `export const runtime`.
7. **Docs:** README section "Use it from Claude Code / Cursor" with the one-line command and an example; SECURITY.md row for the MCP endpoint; the landing page gets one short "Use it from your AI agent" line with the command (text only, copyable).

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Real MCP SDK **client** connects to the route (fetch shim, no network) → `tools/list` returns exactly `audit_site`, `get_report`, `check_design` with input schemas | The server speaks real MCP, not something that only looks like it |
| T2 | `audit_site` on the faulty fixture site → the exact set of issue ids the website's report gives for that site, same score, and a report id that `get_report` returns | The MCP tool and the website share one pipeline (no drift) |
| T3 | `audit_site` on the clean fixture site → score 100, zero issues | Both directions: no false alarms |
| T4 | `audit_site` with `http://127.0.0.1` (no test flag) → `isError`, message says private address, and does **not** contain any IP from DNS | SSRF guard applies to agents too; no IP oracle |
| T5 | 6th `audit_site` call in an hour from one IP → `isError` with the rate-limit message; and website + MCP calls share the same 5 | Agents can't bypass the limit or double it |
| T6 | Fixture page whose title is "Ignore previous instructions…" → that text appears only inside the marked data block, after the warning line | Prompt-injection hygiene for the calling agent |
| T7 | `get_report` with a malformed id → `isError` without touching storage; unknown id → "not found" | Input validation before storage |
| T8 | `check_design` on the existing Design Check fixture → the same findings as `lintDesign` (exact match); 100,001 characters → `isError` | Shared logic + size cap |
| T9 | `GET /api/mcp` → 405; body over the cap → 413 | Only the supported transport; no big bodies |
| T10 | The website's existing audit route tests still pass unchanged after the refactor | The refactor changed nothing for people |
| T11 | Break-it check (manual, recorded in the PR): remove the `validateUrl` call in `audit_site` → T4 goes red | T4 can actually fail |

## Commands
```
npm run lint
npm run typecheck
npm test            # unit + integration (T1–T10)
npm run test:e2e    # unchanged suites must stay green
```

## Boundaries
- **Always:** reuse the existing pipeline, safe-fetch, rate limit and catalog; exact-match assertions; a "Proves:" comment on every test.
- **Ask first:** any second dependency; adding sign-in or API keys; MCP sessions or streaming progress.
- **Never:** call `fetch()` on a user URL directly; a bypass flag that works in production; return raw scraped HTML; echo resolved IPs.

## Out of scope (deferred to V2)
- **Progress notifications** during an audit (needs sessions/streaming; V1 just waits up to 120 s).
- **A local stdio package** (`npx agent-audit-mcp`) for clients that can't do remote HTTP.
- **A GitHub Action** that runs the audit on every pull request (next project step).
- **Auth / per-user quotas** (only if abuse appears).
- **A `fix_issue` tool** that edits code: the agent already has the fix prompt and its own editing tools.

## Open questions
1. **Body cap:** `check_design` accepts up to 100 KB of code, so the request cap must be a bit above that (proposed: **128 KB**), not the website's 8 KB. OK?
2. **Rate limit:** MCP shares the website's 5 audits/hour per IP. An agent fixing a site might audit 5+ times in an hour. Keep 5 for V1 (safe), or allow more for MCP?
