# Design: Agent Audit

## Idea
Agent Audit **proofreads work an AI agent shipped**. The visual language is a reviewer marking up a draft: draft-paper backgrounds, navy ink, and a **yellow highlighter** that marks every fault. The hero shows the actual thing: an agent's HTML with faulty lines highlighted and short notes in the margin.

## Tokens (all in `src/styles/tokens.css`, OKLCH, light and dark via `light-dark()`)
| Token | Role |
|---|---|
| `background` / `surface` / `surface-muted` | Draft paper (light) or deep ink-navy (dark); the surface is a sheet lifted off it |
| `foreground` / `muted-foreground` | Navy ink; graphite for secondary text |
| `primary` / `primary-foreground` | Actions are written in ink (paper in dark mode) |
| `highlight` / `highlight-foreground` | **The one loud colour.** Only for marking faults, the score band, text selection and link underlines |
| `critical` / `warning` / `info` / `success` (+ `-subtle`) | Severity text and tags. Every pair is ≥ 5.5:1 contrast (computed) |
| `shadow-paper` | A soft, offset paper shadow. Never a coloured glow |

## Type
IBM Plex, one family with three voices:
- **Plex Sans Condensed** 700 for headings and the score numeral: tight, confident, set large.
- **Plex Sans** 400–600 for reading.
- **Plex Mono** only for real code, URLs and prompts. Never as decoration.

## Rules
- Left-aligned layouts. No identical card grids, no all-caps labels, no eyebrows above headings, no gradients.
- The highlighter appears only where something is being *marked*. If everything is highlighted, nothing is.
- One motion moment: highlighter marks draw in once on the landing page. Disabled with `prefers-reduced-motion`.
- Numbers mean something: the 1–2–3 steps are a real sequence.
- Accessibility is part of the design: axe WCAG 2.1 AA must pass in both themes (`tests/e2e/a11y.spec.ts`).
