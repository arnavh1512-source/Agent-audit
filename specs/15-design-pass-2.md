# Spec 15: Design pass 2 (show the product)

## Goal
Arnav asked for a better design than the first redesign. The landing page explains the product but doesn't **show** what you get. Show it, and make every list carry information.

## Requirements
1. A "What you get back" section with a **sample report rendered by the real report builder, catalog and prompt templates**, from made-up findings on a reserved `.example` domain, labelled as an example.
2. A `SeverityBar` (proportional bar plus counts as text; the bar is decorative, `aria-hidden`) on the sample and on real report pages.
3. "What it looks for" items carry their real severity.
4. The nav marks the current page (`aria-current="page"`), and the footer links product pages, the source, security notes and the mistake log.
5. Remove the now-duplicate standalone example prompt.
6. One `scoreBand()` shared by real reports and the sample.

## Acceptance
- axe WCAG AA passes in both themes; all e2e tests pass; the self-audit still passes.
- `scoreBand` boundaries are tested (90 / 50).
