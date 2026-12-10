Tools: Agent Audit (this repo) and claude-seo 2.7.1 (scripts/page_checks.py).

| Category | Agent Audit precision | Agent Audit recall | AA false alarms | AA missed | claude-seo precision | claude-seo recall | CS false alarms | CS missed |
|---|---|---|---|---|---|---|---|---|
| `title-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `title-too-long` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `title-too-short` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `description-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `description-too-long` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `h1-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `h1-multiple` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `canonical-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `canonical-elsewhere` | 100% | 100% | 0 | 0 | 100% | 50% | 0 | 1 |
| `noindex` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `img-alt-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `lang-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `viewport-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `og-image-missing` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `jsonld-invalid` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `og-url-mismatch` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `meta-refresh` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| `mixed-content` | 100% | 100% | 0 | 0 | 100% | 100% | 0 | 0 |
| **Overall** | 100% | 100% | 0 | 0 | 100% | 96% | 0 | 1 |

Disagreements with the labels:

| Tool | Page | Category | Kind |
|---|---|---|---|
| claude-seo | `canonical-trailing-slash` | `canonical-elsewhere` | missed |
