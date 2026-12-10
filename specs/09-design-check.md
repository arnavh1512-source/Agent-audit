# Spec 09: Design Check (raw colours and default palette classes)

## Plain-English goal
AI coding agents love hard-coding colours: `#22c55e` here, `bg-emerald-500` there. The result is a site with fifty slightly different greens and no dark mode. The Design Check lets you paste CSS, Tailwind classes or JSX, and lists every raw colour and default-palette class, each with a suggested semantic token to use instead.

## Requirements
1. `lintDesign(source)` in `src/lib/design-lint/lint.ts` is a **pure function** that runs in the browser. Pasted code is never sent to our server.
2. It finds, with line and column:
   - `hex`: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` used as a **value**: after `:`, `(`, `[`, `=`, a quote or a comma. Not CSS id selectors like `#add {` and not HTML entities like `&#123;`.
   - `color-function`: `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`, `color()`.
   - `named-color`: CSS named colours (`red`, `white`, `rebeccapurple` …) as the value of a colour property (`color`, `background`, `background-color`, `border(-*)-color`, `fill`, `stroke`, `outline-color`, `text-decoration-color`).
   - `palette-class`: Tailwind default palette utilities with any variants and modifiers: `bg-emerald-500`, `hover:text-slate-700`, `dark:border-zinc-800/50`, `!bg-red-600`, plus `bg-white`, `text-black`.
   - `arbitrary-color`: Tailwind arbitrary colour values: `bg-[#fff]`, `text-[rgb(0,0,0)]`, `border-[color:var(--x)]` excluded (a variable is fine).
3. **Token definitions are fine:** a raw colour on a line that defines a CSS custom property (`--color-primary: oklch(…)`) is reported separately as `token-definition` (info), not as a problem. That's where raw values belong.
4. Each finding has a **suggestion**: palette classes map to a semantic token by colour family (reds → `critical`, amber/yellow/orange → `warning`, green/emerald/lime/teal → `success`, blue/sky/cyan/indigo → `info` or `primary`, grays → `foreground`/`muted-foreground`/`surface`/`border`), keeping the utility prefix (`bg-`, `text-`, `border-`).
5. `/design-check` page: a labelled textarea, a "Check" button, a summary count, a results table (line, what was found, suggestion), and a copyable fix prompt for Claude Code. Results are rendered as text.
6. The temporary scanner `tests/helpers/color-scan.ts` (milestone 1) is deleted. The repo's own "no raw colours" test now uses `lintDesign`.

## Acceptance criteria
- [ ] A sample with every kind of violation produces the exact expected findings, with lines and columns.
- [ ] Clean code (semantic classes, `var(--x)`, id selectors, entities, token definitions) produces **no problems**.
- [ ] Our own `src/` passes the linter (except tokens.css and files that demonstrate violations on purpose).
- [ ] An e2e test pastes a sample on `/design-check` and sees the findings.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Mixed sample → exact findings | Every detector, with positions |
| T2 | Clean sample → `[]` | No false positives on correct code |
| T3 | Variants and modifiers (`md:hover:`, `/50`, `!`) | Real-world Tailwind syntax is caught |
| T4 | `--color-x: #fff` → token-definition only | Token files aren't punished |
| T5 | Suggestions by colour family and prefix | Advice is specific |
| T6 | The repo's own `src/` → no problems | We follow our own rule (and the test can fail: shown in PR) |
| T7 | e2e: paste on /design-check → table shows findings | The feature works in the browser |

## Out of scope
Contrast checking, CSS-in-JS evaluation, reading a live site's CSS.
