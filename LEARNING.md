# LEARNING.md

> **Arnav writes this file, in his own words.** Claude Code adds headings and prompts but never fills in answers.
> Rule of thumb: if I can't explain a file here, I can't defend it in an interview.

## Quiz log
| Milestone | Date | Questions answered? | What I got wrong / had to look up |
|---|---|---|---|
| 01 Scaffold | | | |

---

## Milestone 01: scaffold

### `src/styles/tokens.css`
- What is a "semantic" token, and why is `bg-surface` better than `bg-white` or `#ffffff`?
- What does `oklch(0.46 0.085 195)` mean (the three numbers)?
- How does `light-dark()` plus `color-scheme` give us dark mode without duplicating every colour?
- What does `--color-*: initial` do, and why did we switch off Tailwind's palette?

*My explanation:*

### `src/components/theme-script.tsx` and `theme-toggle.tsx`
- Why does the theme script have to be inline in `<head>` instead of inside the React component?
- What is the "flash of wrong theme" and how does the e2e test prove we don't have it?
- Why does the toggle render "Theme" on the server?

*My explanation:*

### `tests/unit/no-raw-colors.test.ts`
- Why is there a test that checks the scanner can detect violations, separate from the test that scans `src/`?

*My explanation:*

### `.github/workflows/ci.yml`
- What runs, when, and what happens to a PR if one step fails?

*My explanation:*
