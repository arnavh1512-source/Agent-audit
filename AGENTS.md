# AGENTS.md: rules for AI coding agents working on Agent Audit

Read this whole file before changing anything. If you break a rule here, it gets logged in AI-MISTAKES.md. When a mistake repeats, a rule gets added here.

## Project in one line
A Next.js app that crawls a user-supplied website (safely) and reports mistakes AI coding agents commonly make, with a ready-to-paste fix prompt for each issue. See PLAN.md for the full plan.

## Workflow (non-negotiable)
1. **Spec first.** Every feature starts with `specs/NN-name.md`: goal, acceptance criteria, test cases (each with "what it proves"), out of scope.
2. **One branch and one PR per feature.** Branch names: `feat/…`, `chore/…`, `docs/…`. Small commits with clear messages.
3. **Self-review before opening a PR.** Edge cases, security, error states, accessibility. Write the findings in the PR's "Self-review" section, including the ones you fixed.
4. **The PR description has 5 parts:** What changed · Why · How tested · Risks · Self-review (use .github/pull_request_template.md).
5. **CI must be green.** Arnav reviews every PR. An agent merges only when Arnav explicitly asks it to merge that PR. Never merge on your own judgement.

## Agent skills workflow
These Claude Code skills are installed from Arnav's starred repos (see PLAN.md §10; reinstall with `scripts/setup-agent-skills.sh`). Use them at these steps:

| Step | Skill | Source |
|---|---|---|
| Write a spec | `spec-driven-development` | addyosmani/agent-skills |
| Review the spec before coding | `plan-eng-review` | garrytan/gstack |
| Implement | `test-driven-development` (failing test first), `incremental-implementation` | addyosmani/agent-skills |
| Security-sensitive code (fetching, input, storage) | `security-and-hardening` | addyosmani/agent-skills |
| Before opening a PR | `review` (diff review for bugs that pass CI), then `verification-before-completion` | gstack, obra/superpowers |
| Test the running app | `qa` | garrytan/gstack |
| SEO rules and real-site audits | `seo-technical`, `seo-page`, `seo-audit` | AgriciDaniel/claude-seo |
| UI pages | `impeccable` (critique/audit), `frontend-ui-engineering` | pbakaus/impeccable, addyosmani |
| Lighthouse milestone | `performance-optimization`, `accessibility-engineering` | addyosmani/agent-skills |
| Add or change an audit check | `add-audit-check` (this repo: `.claude/skills/add-audit-check/`) | project skill |
| Something broke | `debugging-and-error-recovery` / `systematic-debugging` | addyosmani, superpowers |

Each PR's "How it was tested" section names the skills that ran and what they found. If a skill's advice conflicts with this file, **this file wins**.

## Behaviour rules
Adapted from multica-ai/andrej-karpathy-skills (MIT), in our own words:
1. **Think before coding.** State assumptions. If something is unclear or has two readings, ask instead of guessing.
2. **Simplicity first.** Write the minimum code that meets the spec. No speculative options or abstractions.
3. **Surgical changes.** Every changed line traces back to the task. Don't "tidy" unrelated code; mention it instead.
4. **Goal-driven.** Turn each task into a check that can pass or fail (usually a test), and loop until it passes.

## Code rules
- **Colours: semantic tokens only.** Raw colour values (hex, rgb(), hsl(), oklch()) live ONLY in `src/styles/tokens.css`. Components use token classes (`bg-surface`, `text-critical`). Tailwind's default palette is disabled, so `bg-emerald-500` silently does nothing. Don't use it. `tests/unit/no-raw-colors.test.ts` enforces this rule.
- **Never weaken SSRF protection.** All outbound requests to user-supplied URLs go through `src/lib/security/safe-fetch.ts`. Never call `fetch()` directly on a user-supplied URL. Never add a bypass flag that works in production. See SECURITY.md.
- **Checks are pure functions.** A check takes parsed page data and returns issues. No network calls, no globals, no randomness. That keeps them testable against fixture HTML.
- **Scraped content is untrusted.** Render it as text. Never use `dangerouslySetInnerHTML` with anything that came from an audited site.
- **Server-only secrets.** Supabase secret keys are used only in server code (`import "server-only"`). Never prefix a secret with `NEXT_PUBLIC_`.
- **No `export const runtime`.** This project uses Cache Components, which require the Node.js runtime and reject the `runtime` segment config.
- **Read the bundled Next.js docs** (`node_modules/next/dist/docs/`) before using a Next.js API. Next 16 differs from older versions.
- Keep it simple: write the minimum that meets the spec. Don't add a dependency when 20 lines of clear code will do, but DO use a well-tested library for security-sensitive parsing (IP addresses, robots.txt, URLs).

## Testing rules
- **Every test has a `// Proves:` comment** saying what it proves. If you can't say what it proves, delete it.
- **Assert exact results.** For checks, assert the exact set of issues for a fixture, never just `length > 0`.
- **Test both directions:** a faulty fixture must produce the expected issues, and `tests/fixtures/sites/clean` must produce **zero**.
- **Show the test can fail:** for important tests, break the code once, confirm the test goes red, restore it, and mention it in the PR.
- No real internet in tests. Use the local fixture server.
- **Never hand-count expected lengths or positions** (characters, columns, indexes). Compute them with code, e.g. `text.indexOf("#fff") + 1`, or a one-off script whose output you paste. Added after this mistake repeated (AI-MISTAKES #14).

## Honesty rules
- Never invent metrics, users, testimonials or results. Use `[PLACEHOLDER]` for anything not yet earned or measured.
- Lighthouse scores and audit results are recorded only from real runs, with the date.
- AI-MISTAKES.md lists only real mistakes. Never pad it.

## Commands
```
npm run dev         # local dev server
npm run lint        # ESLint
npm run typecheck   # route types + tsc
npm test            # Vitest unit + integration
npm run test:e2e    # Playwright (builds the app first)
```

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
