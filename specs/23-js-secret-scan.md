# Spec 23: Scan the site's own JavaScript files for leaked keys

## Plain-English goal
Many AI-built apps leak API keys inside their **JavaScript files**, not the HTML. For example, a key put in a `NEXT_PUBLIC_` or `VITE_` variable gets copied into the bundle every visitor downloads. Spec 17 only scanned HTML, so these were missed. Now Agent Audit also downloads the site's **own** script files (the ones its pages load) and scans them with the same secret patterns, still masked.

## Requirements
1. **Which scripts:**
   - Every `<script src>` on the audited pages that is on the **same site** (www counts) and not disallowed by robots.txt.
   - Off-site scripts (CDNs, analytics) are **never fetched**: they aren't the site's own code, and fetching them would make us send requests to third parties (AI-MISTAKES #22).
2. **Limits:**
   - At most **20 scripts per audit**, through `safeFetch` (SSRF guard, timeout, 2 MB cap each).
   - Scripts beyond 20 are counted and shown in the coverage box, never silently skipped (spec 21).
3. **Masking:**
   - Script text is scanned with `findSecrets()`, the same patterns and masking as spec 17. The raw text is dropped straight after scanning.
   - Only kind, masked value and script URL are kept.
4. **Issues:** `secret-exposed` (critical), one per secret per script: *"A Stripe live secret key is visible in the JavaScript file https://site/app.js: sk_l…9xQ2"*.
5. **Fix prompt:** the existing secret instructions (revoke and rotate first, move server-side, no `NEXT_PUBLIC_`/`VITE_` prefix) also name JavaScript bundles.
6. **Coverage:** `scriptsScanned` and `scriptsNotScanned` (over the limit). If any were skipped, coverage is incomplete.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Fixture site whose `/app.js` contains a fake key → one `secret-exposed` issue on the script URL, masked; the full key appears nowhere in the issues or the report | Keys in bundles are found, never repeated |
| T2 | The same page also loads an **off-site** script → the fixture server's request log shows that host was never contacted | No request relay to third parties |
| T3 | A script disallowed by robots.txt isn't fetched | Polite: follows robots.txt |
| T4 | 25 same-site scripts → exactly 20 fetched; coverage shows 5 not scanned and complete = false | The limit is visible, not silent |
| T5 | Clean fixture (a script with no secrets) → zero issues; the existing clean and convergence tests still give 100 | No false alarms |
| T6 | Break it (manual, in the PR): skip the same-site filter → T2 goes red | T2 can fail |

## Out of scope
- **Following imports inside scripts** (dynamic chunks loaded by other chunks). V1 scans scripts referenced in the HTML.
- **Source maps.**
