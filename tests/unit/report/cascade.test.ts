import { describe, expect, it } from "vitest";
import { parsePage } from "@/lib/checks/parse";
import { runPageChecks } from "@/lib/checks/page";
import { CATALOG } from "@/lib/report/catalog";

/**
 * Spec 21, T2: fixing one issue must not create another. For each check whose fix could
 * trigger a different check (the cascade table in specs/21-complete-reports.md):
 *  1. its "What to do" must name the full passing target (the phrases below), and
 *  2. a page fixed by following that instruction literally must have zero page issues.
 */

const URL_ = "https://s.test/page";
const GOOD = {
  title: "Teeth whitening in Ahmedabad | Bright Smile", // 30–60 chars
  description: "Professional teeth whitening at Bright Smile Dental in Ahmedabad: one visit, safe results, and clear prices. Book online or call us today.", // 120–160
};
function page(over: Partial<Record<"title" | "description" | "canonical" | "ogUrl" | "head" | "body", string>> = {}) {
  const canonical = over.canonical ?? URL_;
  const head = [
    `<title>${over.title ?? GOOD.title}</title>`,
    `<meta name="description" content="${over.description ?? GOOD.description}">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    over.canonical === "none" ? "" : `<link rel="canonical" href="${canonical}">`,
    `<meta property="og:title" content="t"><meta property="og:description" content="d">`,
    `<meta property="og:url" content="${over.ogUrl ?? (over.canonical === "none" ? URL_ : canonical)}"><meta property="og:image" content="https://s.test/og.png">`,
    over.head ?? "",
  ].join("");
  return parsePage(`<!doctype html><html lang="en"><head>${head}</head><body><h1>Whitening</h1>${over.body ?? ""}</body></html>`, URL_);
}
const issues = (p: ReturnType<typeof page>) => runPageChecks(p, { isHomepage: false, xRobotsTag: "" }).map((i) => i.id);

// [check whose fix could cascade, the check it could trigger, phrases its instruction must contain]
const CASCADES: [string, string, string[]][] = [
  ["title-too-long", "title-too-short / title-duplicate", ["30–60", "unique"]],
  ["title-too-short", "title-too-long / title-duplicate", ["30–60", "unique"]],
  ["meta-description-too-long", "meta-description-too-short / -duplicate", ["120–160", "unique"]],
  ["meta-description-too-short", "meta-description-too-long / -duplicate", ["120–160", "unique"]],
  ["canonical-missing", "og-url-mismatch", ["og:url"]],
  ["canonical-multiple", "og-url-mismatch", ["og:url"]],
  ["canonical-points-elsewhere", "og-url-mismatch", ["og:url"]],
  ["canonical-target-broken", "og-url-mismatch", ["og:url"]],
  ["canonical-loop", "og-url-mismatch", ["og:url"]],
  ["og-incomplete", "og-url-mismatch", ["same as the canonical"]],
  ["jsonld-invalid", "jsonld-incomplete", ["@context", "@type"]],
  ["img-alt-missing", "img-alt-filename", ["not a file name"]],
  ["broken-link", "a new page missing its basics", ["30–60", "120–160", "<h1>", "canonical"]],
  ["redirect-chain", "redirect-temporary", ["301 or 308"]],
  ["redirect-loop", "redirect-temporary", ["301 or 308"]],
  ["https-missing", "hsts-missing / cookie-insecure", ["Strict-Transport-Security", "Secure"]],
  ["csp-missing", "clickjacking-unprotected", ["frame-ancestors"]],
  ["sitemap-missing", "noindex (critical when a noindex page is in the sitemap)", ["indexable"]],
  ["ai-chat-leftover", "ai-buzzword-copy (rewritten copy that sounds generated)", ["plain, specific language"]],
  ["placeholder-text", "ai-buzzword-copy (filler replaced with generic copy)", ["plain, specific language"]],
  ["ai-buzzword-copy", "ai-buzzword-copy again (still 5+ phrases)", ["fewer than 5"]],
  ["emoji-icons", "an unlabelled icon for screen readers", ["aria-hidden"]],
  ["hreflang-invalid", "hreflang-no-self / hreflang-no-return", ["absolute URL", "self reference", "return link"]],
  ["hreflang-no-self", "hreflang-invalid / hreflang-no-return", ["absolute URL", "return link"]],
  ["hreflang-no-return", "hreflang-invalid / hreflang-no-self", ["absolute URL", "self reference"]],
  ["orphan-page", "a sitemap listing a deleted page", ["remove it from the sitemap", "indexable"]],
  ["img-dimensions-missing", "img-alt-missing", ["alt text"]],
  ["img-too-large", "img-alt-missing / img-dimensions-missing / broken image", ["alt text", "width and height", "every page that uses it"]],
];

describe("fix instructions name the full target (spec 21)", () => {
  // Proves: each instruction that could cause a second issue says how to avoid it, so one
  // round of fixes is enough. Changing an instruction to drop that guidance fails here.
  it.each(CASCADES)("%s → avoids %s", (id, _triggers, phrases) => {
    const text = CATALOG[id].instructions!;
    for (const phrase of phrases) expect(text, `${id} must mention "${phrase}"`).toContain(phrase);
  });
});

describe("pages fixed by following the instructions literally are clean (spec 21)", () => {
  // Proves (patient test): the good baseline page has no issues, so each case below
  // measures only its own change.
  it("baseline page is clean", () => expect(issues(page())).toEqual([]));

  // Proves: following each instruction exactly leaves no follow-up issue on the page.
  it.each([
    ["title-too-long → 30–60, unique", page({ title: "Teeth whitening that is safe, quick and affordable in Ahmedabad" }), page({ title: "Safe teeth whitening in Ahmedabad | Bright Smile" })],
    ["title-too-short → 30–60, unique", page({ title: "Whitening" }), page({ title: "Teeth whitening in Ahmedabad | Bright Smile" })],
    ["description-too-short → 120–160", page({ description: "Teeth whitening." }), page()],
    ["canonical-missing → self canonical, og:url equal", page({ canonical: "none" }), page()],
    ["canonical-points-elsewhere → self canonical and og:url", page({ canonical: "https://s.test/other" }), page()],
    ["jsonld-invalid → valid with @context and @type", page({ head: `<script type="application/ld+json">{"name": "Bright Smile",}</script>` }), page({ head: `<script type="application/ld+json">{"@context":"https://schema.org","@type":"Dentist","name":"Bright Smile"}</script>` })],
    ["img-alt-missing → description, not a file name", page({ body: `<img src="/a.jpg" width="800" height="600">` }), page({ body: `<img src="/a.jpg" width="800" height="600" alt="Dentist explaining whitening to a patient">` })],
  ])("%s", (_name, before, after) => {
    expect(issues(before).length).toBeGreaterThan(0);
    expect(issues(after)).toEqual([]);
  });
});
