# Spec 01: Project scaffold, design tokens, theme, tooling, CI

## Goal
Get a working, empty Next.js app with the rules and tooling that every later feature depends on, so each later PR only adds features and their tests.

## Requirements
1. Next.js 16 (App Router, TypeScript strict, `src/` folder), Tailwind CSS v4, npm.
2. **Semantic design tokens in OKLCH** in one file (`src/styles/tokens.css`). Components use only token-based classes such as `bg-surface`, `text-muted-foreground` and `border-border`.
3. **Tailwind's default colour palette is switched off** (`--color-*: initial`), so a class like `bg-emerald-500` generates no CSS at all. The rule "tokens, not palette" is then enforced by the build, not just by review.
4. **Light and dark themes:**
   - With no saved choice, follow the operating system (`prefers-color-scheme`), even with JavaScript disabled.
   - A toggle button switches theme, and the choice is saved in `localStorage`.
   - No flash of the wrong theme on reload: a tiny inline script sets the theme before the first paint.
5. Tooling: ESLint (Next config), `typecheck` script, Vitest (unit tests), Playwright (end-to-end tests).
6. GitHub Actions workflow running lint, typecheck, unit tests and e2e tests on every pull request and on pushes to `main`.
7. Project docs: `AGENTS.md` (rules for AI agents), `CLAUDE.md` (imports AGENTS.md), `AI-MISTAKES.md`, `LEARNING.md` (skeleton only, Arnav writes the answers), PR template, MIT `LICENSE`.

## Acceptance criteria
- [ ] `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` all pass locally and in CI.
- [ ] No file in `src/` (except `src/styles/tokens.css`) contains a raw hex/rgb/hsl colour or a default Tailwind palette class. A unit test enforces this.
- [ ] Clicking the theme toggle changes `data-theme` on `<html>` and changes the page background colour.
- [ ] After reload, the chosen theme is still applied **before** any JavaScript bundle runs.
- [ ] With an OS dark preference and no saved choice, the page is dark.
- [ ] The toggle is a real `<button>` with an accessible name that says what it will do.

## Test cases
| # | Type | Test | What it proves |
|---|---|---|---|
| T1 | unit | Scan `src/**/*.{ts,tsx,css}` (except tokens.css) for hex/rgb/hsl and palette classes | The "tokens only" rule holds for the whole codebase, not just one file |
| T2 | unit | Feed the scanner a string with `#fff` and `bg-emerald-500` | The scanner can actually detect violations (otherwise T1 passing proves nothing) |
| T3 | e2e | Toggle theme: `data-theme` flips **and** the computed background colour changes | The tokens are wired to the theme, not just the attribute |
| T4 | e2e | Toggle to dark, reload, read `data-theme` before hydration (JavaScript bundles blocked) | The no-flash script works on its own |
| T5 | e2e | Emulate `prefers-color-scheme: dark` with an empty `localStorage` | The system preference is the default |

## Out of scope
Any real page content (landing page is milestone 10), crawling, storage.
