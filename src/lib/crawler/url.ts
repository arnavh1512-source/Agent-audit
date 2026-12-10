/** URL helpers for the crawler. Pure functions, no network. */

/** Normalise for de-duplication: lower-case host, no fragment, no default port. */
export function normalizeUrl(input: string): string {
  const url = new URL(input);
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  // URL already drops default ports (80/443) when serialising.
  return url.href;
}

/** "www.example.com" and "example.com" are one site; other subdomains are not. */
export function siteKey(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, "");
}

export function isSameSite(url: string, siteHost: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === "http:" || u.protocol === "https:") && siteKey(u.hostname) === siteKey(siteHost);
  } catch {
    return false;
  }
}

/** Resolve an href against a base, returning null for anything that isn't http(s). */
export function resolveHref(href: string, base: string): string | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  try {
    const url = new URL(trimmed, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return normalizeUrl(url.href);
  } catch {
    return null;
  }
}
