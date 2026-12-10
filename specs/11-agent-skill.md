# Spec 11: Project skill "add-audit-check"

## Plain-English goal
Adding a new check touches five places (rule, catalog entry, fixtures, tests, docs). Agents (and people) forget one. A project Claude Code skill gives any agent the exact recipe, so new checks arrive complete and tested.

## Requirements
1. `.claude/skills/add-audit-check/SKILL.md` with frontmatter (`name`, `description` saying when to use it).
2. Steps: decide page vs site check → spec → failing test first (exact-match fixture) → rule via `add("id", severity, detail)` → catalog entry (title, explanation, instructions, verify) → clean fixtures stay clean → run every check → PR with the 5 sections.
3. It names the guard rails: checks are pure; never fetch inside a check; details quote scraped values; severities follow PLAN.md §5; compute lengths with code.
4. It points to the real files and tests (no invented paths).

## Acceptance criteria
- [ ] Every path the skill mentions exists (a unit test reads the skill and checks them).
- [ ] The skill's description is specific enough to trigger on "add a check" requests.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Every `src/…` and `tests/…` path in SKILL.md exists | The recipe can't silently go stale when files move |
