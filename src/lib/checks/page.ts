import { siteKey } from "@/lib/crawler/url";
import { slopIssues } from "./slop";
import type { Issue, PageData, Severity } from "./types";

export type PageContext = { isHomepage: boolean; xRobotsTag: string; inSitemap?: boolean };

export const LIMITS = {
  titleMax: 60,
  titleMin: 30,
  descriptionMax: 160,
  descriptionMin: 120,
} as const;

const len = (s: string) => [...s].length; // count characters, not UTF-16 units
const FILLER_ALT = new Set(["image", "photo", "picture", "img", "graphic", "untitled", "pic"]);
const FILENAME_ALT = /(\.(jpe?g|png|gif|webp|avif|svg|bmp)$)|(^(img|dsc|image|photo|screenshot)[\s_-]?\d+)/i;

/**
 * True if a robots directive list contains noindex or none, as whole directives.
 * "max-image-preview:none" must NOT count. "googlebot: noindex" (X-Robots-Tag with
 * a user-agent prefix) must count.
 */
export function hasNoindex(value: string): boolean {
  return value
    .toLowerCase()
    .split(",")
    .map((t) => t.trim())
    .some((t) => {
      const m = /^([a-z0-9_-]+)\s*:\s*(.+)$/.exec(t);
      const directive = m && !m[1].startsWith("max-") && m[1] !== "unavailable_after" ? m[2].trim() : t;
      return directive === "noindex" || directive === "none";
    });
}

function sameUrl(a: string, b: string): boolean {
  try {
    const x = new URL(a);
    const y = new URL(b);
    x.hash = "";
    y.hash = "";
    return x.href === y.href;
  } catch {
    return a === b;
  }
}

function sameSite(a: string, b: string): boolean {
  try {
    return siteKey(new URL(a).hostname) === siteKey(new URL(b).hostname);
  } catch {
    return false;
  }
}

/** JSON-LD shapes: one object, an array of objects, or an object with @graph. */
function jsonLdProblems(value: unknown): string[] {
  const problems: string[] = [];
  const nodeHasType = (n: unknown) => typeof n === "object" && n !== null && "@type" in n;
  const checkTop = (top: unknown, label: string) => {
    if (typeof top !== "object" || top === null || Array.isArray(top)) {
      problems.push(`${label} is not an object`);
      return;
    }
    if (!("@context" in top)) problems.push(`${label} has no @context`);
    const graph = (top as Record<string, unknown>)["@graph"];
    if (Array.isArray(graph)) {
      graph.forEach((n, i) => {
        if (!nodeHasType(n)) problems.push(`${label} @graph[${i}] has no @type`);
      });
    } else if (!nodeHasType(top)) {
      problems.push(`${label} has no @type`);
    }
  };
  if (Array.isArray(value)) value.forEach((v, i) => checkTop(v, `item ${i}`));
  else checkTop(value, "block");
  return problems;
}

const LANGUAGES = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
const REGIONS = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });

/**
 * Spec 25: why an hreflang code is wrong, or null if it's fine. Uses the runtime's own locale
 * data: it knows that "en-UK" means "en-GB" and "eng" means "en", so it can suggest the fix.
 */
export function hreflangProblem(code: string): string | null {
  if (code.toLowerCase() === "x-default") return null;
  if (code.includes("_")) {
    const hyphen = code.replaceAll("_", "-");
    return `use a hyphen: "${hreflangProblem(hyphen) === null ? hyphen : code}"`;
  }
  let canonical: string;
  try {
    canonical = Intl.getCanonicalLocales(code)[0];
  } catch {
    return "not a valid language code";
  }
  const locale = new Intl.Locale(canonical);
  if (!LANGUAGES.of(locale.language)) return "not a known language";
  if (locale.region && !REGIONS.of(locale.region)) return "not a known region";
  if (canonical.toLowerCase() !== code.toLowerCase()) return `use "${canonical}"`;
  return null;
}

const pathOf = (u: string) => {
  try {
    const x = new URL(u);
    return x.pathname + x.search;
  } catch {
    return u;
  }
};

export function runPageChecks(page: PageData, ctx: PageContext): Issue[] {
  const issues: Issue[] = [];
  const add = (id: string, severity: Severity, detail: string) => issues.push({ id, severity, url: page.url, detail });

  // Title
  if (!page.title) add("title-missing", "critical", "The page has no <title>.");
  else if (len(page.title) > LIMITS.titleMax)
    add("title-too-long", "warning", `Title is ${len(page.title)} characters (max ${LIMITS.titleMax}): "${page.title}"`);
  else if (len(page.title) < LIMITS.titleMin)
    add("title-too-short", "info", `Title is ${len(page.title)} characters (aim for ${LIMITS.titleMin}+): "${page.title}"`);

  // Meta description
  const d = page.metaDescription;
  if (!d) add("meta-description-missing", "warning", "The page has no meta description.");
  else if (len(d) > LIMITS.descriptionMax)
    add("meta-description-too-long", "info", `Meta description is ${len(d)} characters (max ${LIMITS.descriptionMax}).`);
  else if (len(d) < LIMITS.descriptionMin)
    add("meta-description-too-short", "info", `Meta description is ${len(d)} characters (aim for ${LIMITS.descriptionMin}+).`);

  // noindex
  const noindexSources = [
    hasNoindex(page.robotsMeta) ? `<meta name="robots"> "${page.robotsMeta}"` : null,
    hasNoindex(ctx.xRobotsTag) ? `X-Robots-Tag header "${ctx.xRobotsTag}"` : null,
  ].filter(Boolean);
  const noindex = noindexSources.length > 0;
  if (noindex) {
    const where = ctx.isHomepage ? "homepage" : ctx.inSitemap ? "page, even though it's listed in the sitemap" : "page";
    add(
      "noindex",
      ctx.isHomepage || ctx.inSitemap ? "critical" : "warning",
      `Search engines are told not to index this ${where} (${noindexSources.join("; ")}).`,
    );
  }

  // Canonical
  const canon = page.canonicals;
  if (canon.length === 0) add("canonical-missing", "warning", "The page has no canonical link.");
  else if (canon.length > 1) add("canonical-multiple", "critical", `The page has ${canon.length} different canonicals: ${canon.join(", ")}`);
  if (canon.length === 1 && !sameUrl(canon[0], page.url)) {
    const offSite = !sameSite(canon[0], page.url);
    add(
      "canonical-points-elsewhere",
      offSite ? "warning" : "info",
      `Canonical points to ${offSite ? "another site" : "another page"}: ${canon[0]}`,
    );
    if (noindex) add("canonical-noindex-conflict", "warning", `The page is noindex but also names ${canon[0]} as its canonical.`);
  }

  // Headings
  if (page.h1Count === 0) add("h1-missing", "warning", "The page has no <h1>.");
  else if (page.h1Count > 1) add("h1-multiple", "info", `The page has ${page.h1Count} <h1> elements.`);

  // Open Graph
  if (!page.og.image) add("og-image-missing", "warning", "No og:image, so shared links show no preview image.");
  const missingOg = (["title", "description", "url"] as const).filter((k) => !page.og[k]).map((k) => `og:${k}`);
  if (missingOg.length) add("og-incomplete", "info", `Missing Open Graph tags: ${missingOg.join(", ")}.`);
  if (page.og.url && canon.length === 1 && !sameUrl(page.og.url, canon[0]))
    add("og-url-mismatch", "info", `og:url (${page.og.url}) differs from the canonical (${canon[0]}).`);

  // JSON-LD
  if (page.jsonLd.length === 0 && ctx.isHomepage) add("jsonld-missing", "info", "The homepage has no JSON-LD structured data.");
  page.jsonLd.forEach((raw, i) => {
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch (e) {
      add("jsonld-invalid", "critical", `JSON-LD block ${i + 1} is not valid JSON (${(e as Error).message}).`);
      return;
    }
    const problems = jsonLdProblems(value);
    if (problems.length) add("jsonld-incomplete", "warning", `JSON-LD block ${i + 1}: ${problems.join("; ")}.`);
  });

  // Images
  const noAlt = page.images.filter((img) => img.alt === null && !img.decorative);
  if (noAlt.length) {
    const sample = noAlt.slice(0, 5).map((i) => i.src || "(no src)").join(", ");
    add("img-alt-missing", "warning", `${noAlt.length} image${noAlt.length > 1 ? "s have" : " has"} no alt attribute: ${sample}${noAlt.length > 5 ? ", …" : ""}`);
  }
  const badAlt = page.images.filter((img) => img.alt && (FILLER_ALT.has(img.alt.trim().toLowerCase()) || FILENAME_ALT.test(img.alt.trim())));
  if (badAlt.length) add("img-alt-filename", "info", `Alt text doesn't describe the image: ${badAlt.slice(0, 5).map((i) => `"${i.alt}"`).join(", ")}`);

  // Meta refresh
  if (page.metaRefresh) add("meta-refresh", "info", `The page uses a meta refresh ("${page.metaRefresh}") instead of a server redirect.`);

  // Language and mobile viewport
  if (!page.lang) add("html-lang-missing", "warning", "The <html> element has no lang attribute, so screen readers and search engines have to guess the language.");
  if (!page.viewport || !/width\s*=\s*device-width/i.test(page.viewport))
    add("viewport-missing", "warning", page.viewport ? `The viewport tag doesn't set width=device-width ("${page.viewport}").` : "The page has no mobile viewport tag.");

  // hreflang (spec 25)
  if (page.hreflang.length) {
    const bad = [
      ...page.hreflang.flatMap((h) => {
        const why = hreflangProblem(h.lang);
        return why ? [`"${h.lang}" (${why})`] : [];
      }),
      ...page.hreflang.filter((h) => !h.absolute).map((h) => `"${h.lang}" → ${pathOf(h.href)} (use an absolute URL)`),
    ];
    if (bad.length) add("hreflang-invalid", "warning", `Invalid hreflang entries: ${bad.join("; ")}`);
    if (!page.hreflang.some((h) => sameUrl(h.href, page.url)))
      add("hreflang-no-self", "warning", `The page lists ${page.hreflang.length} language version${page.hreflang.length > 1 ? "s" : ""} (${page.hreflang.map((h) => h.lang).join(", ")}) but not itself.`);
  }

  // Image dimensions (spec 25): every image that can shift the layout while loading.
  // Decorative images (alt="", aria-hidden, role=presentation) are skipped: they're usually icons
  // sized by the stylesheet, which we can't read (a real false alarm on AdjudoAI, 2026-12-11).
  const unsized = page.images.filter((i) => !i.decorative && i.alt !== "" && !i.sized).map((i) => i.src || "(no src)");
  if (unsized.length)
    add("img-dimensions-missing", "info", `${unsized.length} image${unsized.length > 1 ? "s have" : " has"} no width and height attributes: ${unsized.join(", ")}`);

  // AI slop (spec 24)
  issues.push(...slopIssues(page));

  return issues;
}
