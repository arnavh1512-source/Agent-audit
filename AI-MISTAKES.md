# AI mistakes log

Real mistakes only, made by me (Arnav), Claude Code, or any tool, with how each was caught and fixed. Never padded. When a mistake repeats, a rule goes into AGENTS.md and the entry links to it.

| # | Date | Who / what | Mistake | How it was caught | Fix | Rule added? |
|---|---|---|---|---|---|---|
| 1 | 2026-12-09 | Claude Code (writing `safe-fetch.ts`) | When a redirect hop was **blocked**, the error lost the list of hops already taken. `validateUrl` threw before the loop could attach them, so a report would say "blocked" without showing the redirect that led there. | The integration test "blocks a redirect to the metadata address" asserts the hop list, and it failed on the first run (`expected [] to deeply equal [{…}]`) | Wrapped the per-hop `validateUrl` call so errors carry the hops so far (PR #3) | No: first occurrence |
| 2 | 2026-12-09 | Claude Code (writing docs) | Referred to Arnav as "his" in `LEARNING.md`, `AGENTS.md` and the PR #2 description, without knowing Arnav's pronouns. | Noticed by Claude while editing AGENTS.md during the PR #4 self-review | Replaced with neutral wording ("Arnav's own words"); edited the PR #2 description | No: first occurrence. Rule if it repeats: refer to people by name, or use they/them |
