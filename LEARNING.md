# LEARNING.md

> **Arnav writes this file, in Arnav's own words.** Claude Code adds headings and prompts but never fills in answers.
> Lesson notes live in [`docs/lessons/`](docs/lessons/README.md).
> Rule of thumb: if I can't explain a file here, I can't defend it in an interview.

## Quiz log
| Milestone | Date | Questions answered? | What I got wrong / had to look up |
|---|---|---|---|
| 01 Scaffold | 2026-12-09 | Informal check: Q1 half right, Q2 and Q3 not yet. Lesson 1 quiz, attempt 1: **8/10, pass** | Timing of the head script (it runs before anything is drawn); a passing test can hide a broken checker |
| 02 Safe fetching (SSRF) | 2026-12-09 | Lesson 2 quiz, attempt 1: **7/10, not yet**; attempt 2: **9/10, pass** | DNS rebinding (look the address up once and pin it); a guard that blocks everything also passes the "block" tests, so a test must prove normal sites still work |
| 03 Crawler | 2026-12-10 | Lesson 3 quiz, attempt 1: **8/10, pass** | Where the to-do list starts (only the page you typed in); the main reason for a few pages at a time is to be polite to the site being audited, and it's still faster than one by one |
| 04 Checks | 2026-12-10 | Lesson 4 quiz, attempt 1: **8/10, pass** | Why we test in both directions (a checker that flags everything passes the broken-page test; one that flags nothing passes the clean-site test); a false Critical is a false alarm that costs the user time and trust |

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

*My explanation (Lesson 1 quiz, Q7, written by Arnav, copied as is):*
> the flash is a confusion between light and dark mode and the head instructiong aasks what did the user select and as per that the mode changes to the users preference

### `tests/unit/no-raw-colors.test.ts`
- Why is there a test that checks the scanner can detect violations, separate from the test that scans `src/`?

*My explanation (Lesson 1 quiz, Q8, written by Arnav, copied as is):*
> the fie that passes only checks the button more like testing if everything is alright and the second goes with the internal system which shows that if we caught anything will it light up or not

### `.github/workflows/ci.yml`
- What runs, when, and what happens to a PR if one step fails?

*My explanation:*
