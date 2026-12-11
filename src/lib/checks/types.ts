import type { SecretMatch } from "./security";

export type Severity = "critical" | "warning" | "info";

export type Issue = {
  /** Stable identifier of the check, e.g. "title-missing". Used for grouping, scoring and fix prompts. */
  id: string;
  severity: Severity;
  /** The page (or site URL for site-wide issues) the issue was found on. */
  url: string;
  /** Short human-readable sentence including the actual value found. */
  detail: string;
};

export type PageData = {
  url: string; // final URL of the page
  title: string | null;
  metaDescription: string | null;
  robotsMeta: string; // combined content of <meta name="robots"> and <meta name="googlebot">
  canonicals: string[]; // resolved, de-duplicated in order
  h1Count: number;
  og: { title: string | null; description: string | null; image: string | null; url: string | null };
  jsonLd: string[]; // raw text of each <script type="application/ld+json">
  /** sized: has width and height attributes, or an inline style that reserves its space (spec 25). */
  images: { src: string; alt: string | null; decorative: boolean; sized: boolean }[];
  /** <link rel="alternate" hreflang> entries (spec 25); href resolved, absolute = written as a full URL. */
  hreflang: { lang: string; href: string; absolute: boolean }[];
  metaRefresh: string | null;
  lang: string | null; // <html lang>
  viewport: string | null; // <meta name="viewport"> content
  security: {
    /** http:// scripts, styles, images, iframes and media on an HTTPS page (resolved, de-duplicated). */
    insecureResources: string[];
    /** Form actions that resolve to http:// on an HTTPS page. */
    insecureFormActions: string[];
    /** A password field on a page served over plain HTTP. */
    passwordOnHttp: boolean;
    /** Known secret formats found in the HTML, already masked (raw values are never kept). */
    secrets: SecretMatch[];
  };
  /** Spec 24 (AI slop): what the slop checks read. */
  slop: {
    /** Visible body text, without scripts, styles, code and quotes; curly apostrophes made straight. */
    text: string;
    /** class attributes that mention gradient stops or bg-clip-text (one entry per element). */
    classLists: string[];
    /** Inline style attributes and <style> rule blocks that contain a gradient. */
    css: string[];
    /** Headings, list items, buttons and links whose text starts with an emoji (de-duplicated, in page order). */
    emojiLabels: string[];
  };
};
