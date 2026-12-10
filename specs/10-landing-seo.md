# Spec 10: Landing page with correct SEO, and the /bot page

## Plain-English goal
A front page that explains what Agent Audit does, honestly (no invented numbers or testimonials), and that **passes its own audit**: correct title, description, canonical, Open Graph image, structured data, sitemap and robots.txt. Plus a `/bot` page so website owners can see what our crawler does and how to block it.

## Requirements
1. **Site URL** (`src/lib/site.ts`): `NEXT_PUBLIC_SITE_URL`, else `https://` + `VERCEL_PROJECT_PRODUCTION_URL`, else `http://localhost:3000`. Used as `metadataBase`, for canonicals, the sitemap and the user agent's info URL.
2. **Landing page `/`**: an h1 that says what it is; the main call to action (Audit a website) and a secondary one (Design Check); what it checks (grouped); how it works (crawl, check, fix); an example fix prompt; how it stays safe (SSRF summary, link to SECURITY.md); honest limits. No metrics, users or testimonials.
3. **Metadata on every public page:** a unique title (30–60 characters), a description (120–160 characters), a self-referencing canonical, and Open Graph title/description/url/image. The landing page also has Twitter card tags.
4. **`/opengraph-image`**: 1200×630, generated at build time. Its colours come from `src/styles/og-palette.ts`, which mirrors `tokens.css`, because the image renderer can't read CSS variables. That file is on the raw-colour allowlist.
5. **JSON-LD** on the landing page: `WebApplication` with `@context`, `name`, `url`, `description`, `applicationCategory`, `operatingSystem`. It's built with `JSON.stringify` and `<` is escaped.
6. **`/sitemap.xml`**: `/`, `/audit`, `/design-check`, `/bot`. **`/robots.txt`**: allow all, disallow `/api/` and `/report/`, plus a `Sitemap:` line.
7. **`/bot`**: what AgentAuditBot is, what it fetches, its limits (30 pages, robots.txt, 3 at a time, 2 MB, 8 s), and how to block it (`User-agent: AgentAuditBot` / `Disallow: /`).
8. The crawler's user agent points at `<site URL>/bot` instead of a placeholder.

## Acceptance criteria
- [ ] **Dogfooding:** an e2e test runs Agent Audit on its own production build and gets **no issues except `https-missing`** (local builds are plain HTTP).
- [ ] The landing page's description, canonical, OG and JSON-LD are present (checked by the same audit).
- [ ] robots.txt disallows `/api/` and `/report/`, and the sitemap lists the 4 public pages.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | e2e: audit `http://127.0.0.1:3100/` with the product itself → only `https-missing` | Our own SEO is correct by our own rules |
| T2 | Unit: `siteUrl()` env precedence | Canonicals and the sitemap point at the real domain in production |
| T3 | Unit: JSON-LD escaping of `<` | No `</script>` breakout from structured data |

## Out of scope
Lighthouse tuning (milestone 12).
