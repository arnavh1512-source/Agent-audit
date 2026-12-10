import * as cheerio from "cheerio";
import type { PageData } from "./types";

/** Collapse runs of whitespace and trim. Returns null for missing or empty values. */
export function clean(value: string | undefined | null): string | null {
  if (value == null) return null;
  const v = value.replace(/\s+/g, " ").trim();
  return v === "" ? null : v;
}

function resolve(href: string, base: string): string | null {
  try {
    const u = new URL(href.trim(), base);
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

/** Turn a page's HTML into plain data. The only place checks-related code reads HTML. */
export function parsePage(html: string, url: string): PageData {
  const $ = cheerio.load(html);
  const meta = (selector: string) => clean($(selector).first().attr("content"));

  const canonicals: string[] = [];
  $('link[rel~="canonical" i]').each((_, el) => {
    const href = $(el).attr("href");
    const resolved = href ? resolve(href, url) : null;
    if (resolved && !canonicals.includes(resolved)) canonicals.push(resolved);
  });

  const robotsMeta = $('meta[name="robots" i], meta[name="googlebot" i]')
    .map((_, el) => $(el).attr("content") ?? "")
    .get()
    .join(", ");

  return {
    url,
    // Only the document title: an SVG's <title> inside <body> is not the page title.
    title: clean($("head > title").first().text()),
    metaDescription: meta('meta[name="description" i]'),
    robotsMeta,
    canonicals,
    h1Count: $("h1").length,
    og: {
      title: meta('meta[property="og:title"]'),
      description: meta('meta[property="og:description"]'),
      image: meta('meta[property="og:image"]'),
      url: meta('meta[property="og:url"]'),
    },
    jsonLd: $('script[type="application/ld+json" i]').map((_, el) => $(el).text()).get(),
    images: $("img")
      .map((_, el) => {
        const $el = $(el);
        const role = ($el.attr("role") ?? "").toLowerCase();
        return {
          src: $el.attr("src") ?? "",
          alt: $el.attr("alt") ?? null,
          decorative: role === "presentation" || role === "none" || $el.attr("aria-hidden") === "true",
        };
      })
      .get(),
    metaRefresh: meta('meta[http-equiv="refresh" i]'),
    lang: clean($("html").first().attr("lang")),
    viewport: meta('meta[name="viewport" i]'),
  };
}
