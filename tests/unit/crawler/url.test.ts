import { describe, expect, it } from "vitest";
import { extractLinks } from "@/lib/crawler/crawl";
import { isSameSite, normalizeUrl, resolveHref } from "@/lib/crawler/url";

describe("crawler URL helpers", () => {
  // Proves: two spellings of the same page become one key, so a page is fetched once.
  it("normalises host case, fragments and default ports", () => {
    expect(normalizeUrl("HTTPS://Example.COM:443/About#team")).toBe("https://example.com/About");
    expect(normalizeUrl("http://example.com:80/")).toBe("http://example.com/");
  });

  // Proves: www and bare domain are one site, but other subdomains and schemes are not.
  it("decides what counts as the same site", () => {
    expect(isSameSite("https://www.example.com/a", "example.com")).toBe(true);
    expect(isSameSite("https://example.com/a", "www.example.com")).toBe(true);
    expect(isSameSite("https://blog.example.com/a", "example.com")).toBe(false);
    expect(isSameSite("https://example.org/a", "example.com")).toBe(false);
    expect(isSameSite("ftp://example.com/a", "example.com")).toBe(false);
  });

  // Proves: non-web links (mailto, javascript, tel, pure fragments) are never followed.
  it("ignores non-http hrefs", () => {
    for (const href of ["mailto:a@b.c", "javascript:void(0)", "tel:123", "#top", "  "]) {
      expect(resolveHref(href, "https://example.com/")).toBeNull();
    }
    expect(resolveHref("../x?y=1#z", "https://example.com/a/b/")).toBe("https://example.com/a/x?y=1");
  });

  // Proves: <base href> changes how relative links resolve, and links are de-duplicated.
  it("extracts same-site links respecting <base href>", () => {
    const html = '<base href="/docs/"><a href="intro">1</a><a href="intro#x">2</a><a href="https://other.com/">3</a>';
    expect(extractLinks(html, "https://example.com/page", "example.com")).toEqual(["https://example.com/docs/intro"]);
  });
});
