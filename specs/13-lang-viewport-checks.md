# Spec 13: Language and viewport checks (added with the add-audit-check skill)

## Plain-English goal
Two more mistakes agents make often: forgetting `<html lang="…">` (screen readers then guess the language and mispronounce everything, and search engines guess too) and forgetting the mobile viewport tag (phones render the desktop layout zoomed out, tiny and unreadable).

## Rules (page checks)
| id | Rule | Severity |
|---|---|---|
| `html-lang-missing` | `<html>` has no `lang` attribute, or it's empty | warning |
| `viewport-missing` | No `<meta name="viewport">` containing `width=device-width` | warning |

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | broken.html gains both faults → both appear in the exact list | The rules fire in the full pipeline |
| T2 | clean.html and the clean site → still zero issues | No false positives |
| T3 | `lang=" "` is missing; `lang="en-GB"` is fine; viewport without `width=device-width` is missing | Edge cases |
| T4 | Dogfood: Agent Audit's own pages pass (Next.js adds both by default) | Our own site complies |

## Process note
Followed `.claude/skills/add-audit-check/SKILL.md` step by step. Any gap found in the skill gets fixed in this PR.
