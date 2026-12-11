import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePage } from "@/lib/checks/parse";
import { hasNoindex, runPageChecks } from "@/lib/checks/page";

const fixture = (name: string) => readFileSync(path.resolve(__dirname, "../../fixtures/pages", name), "utf8");
const home = { isHomepage: true, xRobotsTag: "" };
const inner = { isHomepage: false, xRobotsTag: "" };
const check = (html: string, url = "https://page.test/", ctx = inner) => runPageChecks(parsePage(html, url), ctx);
const ids = (html: string, url?: string, ctx = inner) => check(html, url, ctx).map((i) => i.id);
const head = (inside: string, body = "<h1>x</h1>") => `<html lang="en"><head>${inside}</head><body>${body}</body></html>`;

// A head that passes everything, so focused tests only see the rule under test.
const GOOD = [
  "<title>A perfectly reasonable page title here</title>",
  `<meta name="description" content="${"d".repeat(130)}">`,
  '<link rel="canonical" href="https://page.test/">',
  '<meta property="og:title" content="t"><meta property="og:description" content="d">',
  '<meta property="og:image" content="https://page.test/i.png"><meta property="og:url" content="https://page.test/">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
].join("");

describe("page checks: fixtures", () => {
  // Proves: every rule fires on a page full of known faults, and NOTHING extra fires.
  it("broken.html produces exactly the expected issues", () => {
    const issues = runPageChecks(parsePage(fixture("broken.html"), "https://broken.test/"), home);
    expect(issues.map((i) => [i.id, i.severity])).toEqual([
      ["title-too-long", "warning"],
      ["meta-description-missing", "warning"],
      ["noindex", "critical"],
      ["canonical-points-elsewhere", "info"],
      ["canonical-noindex-conflict", "warning"],
      ["h1-multiple", "info"],
      ["og-image-missing", "warning"],
      ["og-incomplete", "info"],
      ["og-url-mismatch", "info"],
      ["jsonld-invalid", "critical"],
      ["jsonld-incomplete", "warning"],
      ["img-alt-missing", "warning"],
      ["img-alt-filename", "info"],
      ["meta-refresh", "info"],
      ["html-lang-missing", "warning"],
      ["viewport-missing", "warning"],
      ["img-dimensions-missing", "info"],
    ]);
    const byId = Object.fromEntries(issues.map((i) => [i.id, i.detail]));
    expect(byId["title-too-long"]).toContain("73 characters");
    expect(byId["og-incomplete"]).toBe("Missing Open Graph tags: og:description.");
    expect(byId["img-alt-missing"]).toBe("2 images have no alt attribute: /hero.jpg, /team.png");
    expect(byId["img-alt-filename"]).toBe('Alt text doesn\'t describe the image: "IMG_2041.jpg", "image"');
  });

  // Proves: the "patient test" for checks. A correct page (including decorative
  // images with alt="" and role="presentation") produces zero issues.
  it("clean.html produces no issues", () => {
    expect(runPageChecks(parsePage(fixture("clean.html"), "https://clean.test/"), home)).toEqual([]);
  });
});

describe("page checks: rules", () => {
  // Proves: lang must be present AND non-empty; a region subtag is fine. The viewport
  // must actually set width=device-width (a viewport tag without it doesn't help phones).
  it("lang and viewport edge cases", () => {
    const page = (htmlAttrs: string, viewport: string) =>
      ids(`<html ${htmlAttrs}><head>${GOOD.replace(/<meta name="viewport"[^>]*>/, "")}${viewport}</head><body><h1>x</h1></body></html>`).filter((i) => i === "html-lang-missing" || i === "viewport-missing");
    const vp = '<meta name="viewport" content="width=device-width, initial-scale=1">';
    expect(page('lang="en-GB"', vp)).toEqual([]);
    expect(page('lang=" "', vp)).toEqual(["html-lang-missing"]);
    expect(page("", vp)).toEqual(["html-lang-missing"]);
    expect(page('lang="en"', '<meta name="viewport" content="initial-scale=1">')).toEqual(["viewport-missing"]);
    expect(page('lang="en"', "")).toEqual(["viewport-missing"]);
  });

  // Proves: length limits are exactly 30–60, measured after collapsing whitespace.
  it("title length boundaries", () => {
    const withTitle = (t: string) => ids(head(GOOD.replace(/<title>.*?<\/title>/, `<title>${t}</title>`)));
    expect(withTitle("a".repeat(30))).toEqual([]);
    expect(withTitle("a".repeat(60))).toEqual([]);
    expect(withTitle("a".repeat(29))).toEqual(["title-too-short"]);
    expect(withTitle("a".repeat(61))).toEqual(["title-too-long"]);
    // 94 raw characters but 31 after collapsing whitespace → neither too long nor too short.
    expect(withTitle(Array(8).fill("abc").join("  \n        "))).toEqual([]);
  });

  // Proves: an empty or whitespace-only title counts as missing.
  it("treats empty titles as missing", () => {
    expect(ids(head(GOOD.replace(/<title>.*?<\/title>/, "<title>   </title>")))).toEqual(["title-missing"]);
  });

  // Proves: noindex is found in meta robots, googlebot meta and the header, and the
  // homepage case is critical while other pages are warnings.
  it("detects noindex from all sources with the right severity", () => {
    expect(check(head(GOOD + '<meta name="robots" content="noindex">'), undefined, home)[0]).toMatchObject({ id: "noindex", severity: "critical" });
    expect(check(head(GOOD + '<meta name="googlebot" content="NOINDEX">'))[0]).toMatchObject({ id: "noindex", severity: "warning" });
    expect(check(head(GOOD + '<meta name="robots" content="none">'))[0]).toMatchObject({ id: "noindex" });
    expect(check(head(GOOD), undefined, { isHomepage: false, xRobotsTag: "noindex" })[0].detail).toContain("X-Robots-Tag");
    expect(ids(head(GOOD + '<meta name="robots" content="index, follow">'))).toEqual([]);
  });

  // Proves: noindex matching works on whole directives. "max-image-preview:none" is a
  // harmless setting and must NOT be flagged; a user-agent-prefixed header must be.
  it("parses robots directives precisely", () => {
    expect(hasNoindex("index, follow, max-image-preview:none, max-snippet:-1")).toBe(false);
    expect(hasNoindex("googlebot: noindex")).toBe(true);
    expect(hasNoindex("NoIndex")).toBe(true);
    expect(hasNoindex("noindexer")).toBe(false);
    expect(hasNoindex("")).toBe(false);
  });

  // Proves: an SVG <title> in the body is never mistaken for the page title.
  it("ignores SVG titles", () => {
    const html = `<html><head></head><body><h1>x</h1><svg><title>Close icon</title></svg></body></html>`;
    expect(check(html).map((i) => i.id)).toContain("title-missing");
  });

  // Proves: canonicals are resolved before comparing, identical duplicates are not
  // "multiple", and off-site canonicals are more serious than same-site ones.
  it("canonical rules", () => {
    const withCanon = (c: string, url = "https://page.test/") => check(head(GOOD.replace(/<link rel="canonical"[^>]*>/, c).replace('<meta property="og:url" content="https://page.test/">', "")), url);
    expect(withCanon('<link rel="canonical" href="/">').map((i) => i.id)).toEqual(["og-incomplete"]);
    expect(withCanon("").map((i) => i.id)).toEqual(["canonical-missing", "og-incomplete"]);
    expect(withCanon('<link rel="canonical" href="/a"><link rel="canonical" href="/a">').map((i) => i.id)).toEqual(["canonical-points-elsewhere", "og-incomplete"]);
    expect(withCanon('<link rel="canonical" href="/a"><link rel="canonical" href="/b">').map((i) => i.id)).toEqual(["canonical-multiple", "og-incomplete"]);
    expect(withCanon('<link rel="canonical" href="https://www.page.test/x">')[0]).toMatchObject({ severity: "info" });
    expect(withCanon('<link rel="canonical" href="https://other.test/">')[0]).toMatchObject({ severity: "warning", detail: "Canonical points to another site: https://other.test/" });
  });

  // Proves: JSON-LD validity handles all common shapes (object, array, @graph).
  it("JSON-LD shapes", () => {
    const ld = (json: string) => ids(head(`${GOOD}<script type="application/ld+json">${json}</script>`));
    expect(ld('{"@context":"https://schema.org","@type":"Thing"}')).toEqual([]);
    expect(ld('[{"@context":"https://schema.org","@type":"A"},{"@context":"https://schema.org","@type":"B"}]')).toEqual([]);
    expect(ld('{"@context":"https://schema.org","@graph":[{"@type":"A"},{"name":"no type"}]}')).toEqual(["jsonld-incomplete"]);
    expect(ld("not json")).toEqual(["jsonld-invalid"]);
    expect(ld('"just a string"')).toEqual(["jsonld-incomplete"]);
  });

  // Proves: JSON-LD missing is only reported for the homepage.
  it("jsonld-missing only on the homepage", () => {
    expect(ids(head(GOOD), "https://page.test/", home)).toEqual(["jsonld-missing"]);
    expect(ids(head(GOOD))).toEqual([]);
  });

  // Proves: decorative images are not flagged; missing alt and filename alt are.
  it("image alt rules", () => {
    const imgs = (body: string) => ids(head(GOOD, `<h1>x</h1>${body}`));
    expect(imgs('<img width="1" height="1" src="a.png" alt=""><img width="1" height="1" src="b.png" aria-hidden="true"><img width="1" height="1" src="c.png" role="none">')).toEqual([]);
    expect(imgs('<img width="1" height="1" src="a.png" alt="A dentist explaining an x-ray to a patient">')).toEqual([]);
    expect(imgs('<img width="1" height="1" src="a.png" alt="DSC_0042">')).toEqual(["img-alt-filename"]);
    expect(imgs('<img width="1" height="1" src="a.png">')).toEqual(["img-alt-missing"]);
  });

  // Proves: the detail for many missing alts is capped at 5 examples.
  it("caps the image sample at 5", () => {
    const body = Array.from({ length: 7 }, (_, i) => `<img width="1" height="1" src="/${i}.png">`).join("");
    const issue = check(head(GOOD, `<h1>x</h1>${body}`))[0];
    expect(issue.detail).toBe("7 images have no alt attribute: /0.png, /1.png, /2.png, /3.png, /4.png, …");
  });
});
