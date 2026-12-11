# Spec 24: AI slop checks

## Plain-English goal
Sites built with AI often ship "AI slop": text the AI forgot to remove ("As an AI language model…", "Certainly! Here's your hero section"), template placeholders ("Lorem ipsum", "[Your Company Name]"), generic AI-sounding marketing copy ("Unlock the power of… seamless… elevate"), and look-alike design (the purple-to-blue gradient, emoji used as icons). Agent Audit now finds these on every audited page and gives a fix prompt for each, like every other check.

Arnav chose all three kinds (leftovers, buzzword text, look-alike design) on 2026-12-11, and asked that the rules come from his starred repos (stars guide):

| Source (licence) | What we take from it |
|---|---|
| [blader/humanizer](https://github.com/blader/humanizer) (MIT), built on Wikipedia's "Signs of AI writing" | The chat-leftover phrases (§22 chatbot residue, §23 knowledge-limit disclaimers) and the overused-word and sales-language lists (§12, §16) |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0) | The purple gradient rule: a Tailwind `from-` stop in purple/violet/indigo with a `to-` stop in purple/violet/indigo/blue/cyan/pink/fuchsia; gradient text (`bg-clip-text` + a gradient); purple = hue 250°–320° |
| [heydamir/unslop](https://github.com/heydamir/unslop) (CC BY 4.0) | "Signs of slop": purple-blue and violet-pink gradients, gradient text, emoji as nav icons and label decoration |
| [Nutlope/hallmark](https://github.com/Nutlope/hallmark) (MIT) | Confirms "emoji bullets" and "never an emoji as an icon" |

We re-implement the rules in our own TypeScript (no code is copied) and credit the sources in the code and README.

## Requirements

### What text is read
1. `parsePage` adds the page's **visible text**: the text of `<body>`, without `<script>`, `<style>`, `<noscript>`, `<template>`, `<svg>`, and without **quoted or code text**: `<code>`, `<pre>`, `<kbd>`, `<samp>`, `<blockquote>`, `<q>`. Quoted and code text is skipped so a blog post *about* AI that quotes "As an AI language model" isn't flagged.
2. It also adds the page's **design hints**: every `class` attribute value, every inline `style` attribute, and the text of every `<style>` element. External stylesheets are **not** fetched (out of scope).
3. Matching is case-insensitive and on whole words or phrases (so "seamlessly" matches "seamless", but "elevator" doesn't match "elevate").

### The checks (all page checks: pure functions in `src/lib/checks/slop.ts`)
| Id | Severity | Rule |
|---|---|---|
| `ai-chat-leftover` | warning | The visible text contains a phrase an AI chat assistant says to its user, not to a site visitor (humanizer §22–23): "as an AI language model", "as an AI developed by", "I hope this helps", "great question!", "you're absolutely right", "certainly! here", "sure! here", "would you like me to", "should I continue?", "here's a revised version", "as of my last (training/knowledge) update", "my knowledge cutoff", "regenerate response". Generic phrases from §22 that real sites use ("let me know", "of course") are left out on purpose. |
| `placeholder-text` | warning | The visible text contains template filler: "lorem ipsum", a bracketed fill-in (`[Your Name]`, `[Company Name]`, `[Insert …]`, `[Placeholder]`), a fake contact (an address at `example.com`/`.org`/`.net`, `john.doe@…`, `123-456-7890`, `(555) 555-…`), or a visible `TODO:` / `FIXME:` (capitals, as developers write them). |
| `ai-buzzword-copy` | info | The visible text uses **5 or more different** phrases from a fixed list: humanizer's strongest overused AI words (§12: "delve", "tapestry", "testament to", "meticulous", "intricate", "interplay", "pivotal", "garner", "showcasing", "vibrant", "bolster", "underscores") and sales language (§16: "nestled", "in the heart of", "groundbreaking", "breathtaking", "renowned", "diverse array", "exemplifies"), plus common AI marketing lines ("unlock the power", "harness the power", "seamless", "elevate your", "in today's fast-paced world", "game-changer", "revolutionize", "cutting-edge", "take it to the next level", "supercharge", "unleash"). One or two are normal writing; five different ones on one page reads as generated. Plain words humanizer also lists but real copy needs ("key", "valuable", "crucial", "enhance") are left out. |
| `ai-gradient-cliche` | info | One element's design hints show the stock AI look (impeccable, unslop): **(a)** a Tailwind gradient with a `from-` stop in purple/violet/indigo and a `to-` stop in purple/violet/indigo/blue/cyan/pink/fuchsia; **(b)** gradient text: `bg-clip-text` with a Tailwind gradient (`bg-gradient-to-*` or `bg-linear-to-*`), or CSS `background-clip: text` next to a gradient; or **(c)** a CSS `linear-`/`radial-gradient(…)` with a purple stop (hue 250°–320°, not grey) and another stop that is purple, blue (180°–250°) or pink (320°–350°). The explanation says to ignore it if purple is the brand's chosen colour (impeccable turns this check off in that case). |
| `emoji-icons` | info | 3 or more headings (`h1`–`h6`), list items, buttons or links on the page **start with an emoji** ("🚀 Fast setup", "✨ Easy", "🏠 Home"): emoji used as icons or label decoration (unslop, hallmark), instead of one real icon set. |

4. **One issue per check per page**, and the detail lists **every** phrase or example found, with counts, never a cut-off list (spec 21): *`Found 2 AI chat phrases: "Certainly! Here's" (1), "I hope this helps" (1)`*.
5. Severities follow PLAN.md §5: nothing here breaks indexing or access, so leftovers and placeholders are **warning** (visitors see them; they hurt trust and quality) and the opinion-based ones (buzzwords, gradient, emoji icons) are **info** (worth knowing).

### Fix prompts (catalog)
6. Each id gets a catalog entry with a complete target (spec 21 cascade rule):
   - `ai-chat-leftover`: delete the assistant text, write the real copy, then search **all** source files for the same phrases.
   - `placeholder-text`: replace every placeholder with real content; if real content isn't known yet, remove the section instead of leaving filler.
   - `ai-buzzword-copy`: rewrite in plain, specific language (what the product does, for whom, with a concrete fact), keeping fewer than 5 of the listed phrases.
   - `ai-gradient-cliche`: replace with the brand's own colour tokens (links to the Design Check page).
   - `emoji-icons`: use a consistent icon set with `aria-hidden="true"`, or no icon.

### Report and other surfaces
7. The new issues appear in the web report, the MCP `audit_site` output and the GitHub Action automatically (they share one pipeline). No other changes.
8. **README:** a new section explains, in simple words for a non-technical reader, what the auditor checks (including AI slop) and how to read a report, and credits the four source repos.
9. Agent Audit's own site must produce **none** of these (dogfood e2e test). If it does, fix our site, not the rule.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | A fixture page with every kind of slop → exactly the 5 expected issues, with exact details | Every detector works and lists everything it found |
| T2 | The clean fixture page and clean fixture site → zero slop issues; the convergence test still scores 100 | No false alarms on normal pages |
| T3 | Chat phrases inside `<code>`, `<pre>` and `<blockquote>`, and in `<script>`/`<style>` → not flagged | Quoting or teaching about AI isn't punished |
| T4 | 4 different buzzwords → nothing; 5 → `ai-buzzword-copy` | The threshold is exact |
| T5 | "elevator", "unseamless"-style near words and a real email (`hello@arnav.dev`) → not flagged | Whole-word matching, no false alarms on real contacts |
| T6 | Gradient: `from-purple-500 to-blue-500` flagged; `from-emerald-500 to-teal-500` not; `bg-clip-text bg-gradient-to-r from-sky-400 to-emerald-400` flagged (gradient text); inline `linear-gradient(#7c3aed, #3b82f6)` flagged; `linear-gradient(#fff, #eee)` and `linear-gradient(#7c3aed, #f59e0b)` (purple to amber) not | The gradient rule matches the cliché, not every gradient |
| T7 | 2 emoji headings → nothing; 3 → `emoji-icons`; emoji in the middle of a heading → not counted | The emoji rule is exact |
| T8 | Every new id has a catalog entry and passes the cascade (complete-target) test | Fix prompts are complete |
| T9 | The fault fixture site's run test includes the new issues; the faulty-fixed fixture (with the slop fixed per the prompts) still scores 100 | Fixing per our prompts clears the issues in one round |
| T10 | Break it (manual, in the PR): stop skipping `<blockquote>` → T3 goes red | T3 can fail |

## Out of scope (V1)
- **The generic "three feature cards" layout.** Arnav picked look-alike design, but a crawl can't reliably tell an AI-made card grid from a normal one; this would mostly produce false alarms. V1 covers the two design tells that can be detected precisely (gradient, emoji icons).
- **Fetching external stylesheets.** Gradients defined only in a separate CSS file (not in Tailwind classes, inline styles or `<style>`) are missed. The coverage box doesn't claim otherwise.
- **An "AI-written" probability score** or any AI model call: every rule is a fixed list or pattern, so results are explainable and repeatable.
- Languages other than English.
- **Unrendered template variables** (`{{ name }}`): Vue and Angular pages legitimately contain them in the HTML before the browser runs, so this would raise false alarms.
- **"TBD"**: real event and pricing pages use it on purpose.
- **`oklch()` colours** in the CSS gradient rule (Tailwind v4 compiles to them, but mostly in external stylesheets, which V1 doesn't read; its class names are still caught).
- Adding these categories to the accuracy eval (spec 19): claude-seo has no equivalent checks to compare against.
