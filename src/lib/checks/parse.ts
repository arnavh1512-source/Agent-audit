import * as cheerio from "cheerio";
import { findSecrets } from "./security";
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

const SUBRESOURCES = [
  ["script[src]", "src"],
  ['link[rel~="stylesheet" i][href]', "href"],
  ["img[src]", "src"],
  ["iframe[src]", "src"],
  ["video[src], audio[src], source[src], embed[src]", "src"],
  ["object[data]", "data"],
] as const;

function security($: cheerio.CheerioAPI, html: string, url: string): PageData["security"] {
  const https = url.startsWith("https:");
  const insecure = (selector: string, attr: string) =>
    $(selector)
      .map((_, el) => resolve($(el).attr(attr) ?? "", url))
      .get()
      .filter((u): u is string => u !== null && u.startsWith("http:"));
  return {
    insecureResources: https ? [...new Set(SUBRESOURCES.flatMap(([sel, attr]) => insecure(sel, attr)))] : [],
    insecureFormActions: https ? [...new Set(insecure("form[action]", "action"))] : [],
    passwordOnHttp: !https && $('input[type="password" i]').length > 0,
    secrets: findSecrets(html),
  };
}

// Spec 24: quoted and code text is skipped so a page *about* AI isn't flagged for quoting it.
const NOT_VISIBLE = "script, style, noscript, template, svg, code, pre, kbd, samp, blockquote, q";
const LABELS = "h1, h2, h3, h4, h5, h6, li, button, a, [role=button]";
// Starts with an emoji. ©, ®, ™, ‼, ⁉, ℹ, arrows and the ✔/✖ text marks are pictographic but read as text.
const EMOJI_START = /^(?![\u00A9\u00AE\u203C\u2049\u2122\u2139\u2190-\u21FF\u2714\u2716])\p{Extended_Pictographic}/u;

/** What the AI slop checks read (spec 24). Runs last: it removes non-visible elements from $. */
function slop($: cheerio.CheerioAPI): PageData["slop"] {
  const emojiLabels: string[] = [];
  $(LABELS).each((_, el) => {
    if ($(el).closest(NOT_VISIBLE).length) return;
    const label = clean($(el).text());
    if (label && EMOJI_START.test(label)) {
      const shortLabel = [...label].slice(0, 60).join("");
      if (!emojiLabels.includes(shortLabel)) emojiLabels.push(shortLabel);
    }
  });
  const classLists = $("[class]")
    .map((_, el) => clean($(el).attr("class")) ?? "")
    .get()
    .filter((c) => /(?:^|[\s:])(?:from-|bg-clip-text)/.test(c));
  const css = [
    ...$("[style]").map((_, el) => $(el).attr("style") ?? "").get(),
    ...$("style").map((_, el) => $(el).text().split("}")).get(),
  ].filter((c) => /gradient\(/i.test(c));

  $("body").find(NOT_VISIBLE).remove();
  const text = $("body")
    .find("*")
    .addBack()
    .contents()
    .filter((_, node) => node.type === "text")
    .map((_, node) => $(node).text())
    .get()
    .join(" ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  return { text, classLists, css, emojiLabels };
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
        const style = ($el.attr("style") ?? "").toLowerCase();
        const styled = /aspect-ratio\s*:/.test(style) || (/(^|;)\s*width\s*:/.test(style) && /(^|;)\s*height\s*:/.test(style));
        return {
          src: $el.attr("src") ?? "",
          alt: $el.attr("alt") ?? null,
          decorative: role === "presentation" || role === "none" || $el.attr("aria-hidden") === "true",
          sized: ($el.attr("width") !== undefined && $el.attr("height") !== undefined) || styled,
        };
      })
      .get(),
    hreflang: $('link[rel~="alternate" i][hreflang]')
      .map((_, el) => {
        const raw = ($(el).attr("href") ?? "").trim();
        return { lang: ($(el).attr("hreflang") ?? "").trim(), href: resolve(raw, url) ?? raw, absolute: /^https?:\/\//i.test(raw) };
      })
      .get(),
    metaRefresh: meta('meta[http-equiv="refresh" i]'),
    lang: clean($("html").first().attr("lang")),
    viewport: meta('meta[name="viewport" i]'),
    security: security($, html, url),
    slop: slop($), // last: it removes non-visible elements from $
  };
}
