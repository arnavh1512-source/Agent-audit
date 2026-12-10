import type { Issue, PageData } from "./types";

/**
 * Security checks (spec 17). Passive only: they read the HTML and headers the crawler
 * already downloaded. Pure functions, like every other check.
 */

export type SecretMatch = { kind: string; masked: string };

/** First 4 and last 4 characters. Reports are shareable, so a found key is never shown whole. */
export const mask = (value: string) => `${value.slice(0, 4)}…${value.slice(-4)}`;

const PATTERNS: [kind: string, pattern: RegExp][] = [
  ["Stripe live secret key", /\b[sr]k_live_[0-9a-zA-Z]{24,}\b/g],
  ["OpenAI API key", /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{40,}/g],
  ["OpenAI API key", /\bsk-[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20}\b/g],
  ["Anthropic API key", /\bsk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{80,}/g],
  ["AWS access key id", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["GitHub token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b/g],
  ["GitHub token", /\bgithub_pat_[A-Za-z0-9_]{80,}/g],
  ["Slack token", /\bxox[baprs]-[A-Za-z0-9-]{10,}/g],
  ["private key", /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/g],
  ["Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{20,}/g],
];

const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{16,}/g;

/** A Supabase service_role JWT bypasses row-level security. The anon key is public by design. */
function isServiceRoleJwt(token: string): boolean {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    return payload?.role === "service_role";
  } catch {
    return false;
  }
}

/** Finds known secret formats in text. Raw values never leave this function: only masked ones. */
export function findSecrets(text: string): SecretMatch[] {
  const seen = new Set<string>();
  const found: SecretMatch[] = [];
  const add = (kind: string, raw: string) => {
    if (seen.has(raw)) return;
    seen.add(raw);
    found.push({ kind, masked: mask(raw) });
  };
  for (const [kind, pattern] of PATTERNS) for (const m of text.matchAll(pattern)) add(kind, m[0]);
  for (const m of text.matchAll(JWT)) if (isServiceRoleJwt(m[0])) add("Supabase service_role key", m[0]);
  return found;
}

const article = (kind: string) => (/^[aeiou]/i.test(kind) ? "An" : "A");

/** Page-level security issues from data parsePage already collected. */
export function securityPageIssues(page: PageData): Issue[] {
  const issues: Issue[] = [];
  const add = (id: string, severity: Issue["severity"], detail: string) => issues.push({ id, severity, url: page.url, detail });
  const s = page.security;

  for (const secret of s.secrets) add("secret-exposed", "critical", `${article(secret.kind)} ${secret.kind} is visible in the page source: ${secret.masked}`);

  if (s.passwordOnHttp) add("insecure-form", "critical", "A password field is on a page served over plain HTTP, so passwords are sent unencrypted.");
  for (const action of s.insecureFormActions) add("insecure-form", "critical", `A form on this HTTPS page submits to plain HTTP: ${action}`);

  // One issue per insecure resource, so every file to fix is listed (spec 21).
  for (const resource of s.insecureResources) add("mixed-content", "warning", `This HTTPS page loads ${resource} over plain HTTP.`);
  return issues;
}

/** Secrets found in the site's own JavaScript files (spec 23), already masked. */
export function scriptSecretIssues(found: (SecretMatch & { script: string })[]): Issue[] {
  return found.map((s) => ({
    id: "secret-exposed",
    severity: "critical" as const,
    url: s.script,
    detail: `${article(s.kind)} ${s.kind} is visible in the JavaScript file ${s.script}: ${s.masked}`,
  }));
}

export type HeaderInput = { url: string; headers: Record<string, string>; setCookies: string[] };

const VERSION = /\d+\.\d+/;

/** Site-level header issues, checked once on the start page (most sites send the same headers everywhere). */
export function securityHeaderIssues({ url, headers, setCookies }: HeaderInput): Issue[] {
  const issues: Issue[] = [];
  const add = (id: string, severity: Issue["severity"], detail: string) => issues.push({ id, severity, url, detail });
  const h = (name: string) => headers[name.toLowerCase()]?.trim() ?? "";
  const https = url.startsWith("https:");
  const csp = h("content-security-policy");

  if (!csp) add("csp-missing", "warning", "No Content-Security-Policy header, so the browser can't block injected scripts.");
  if (https && !h("strict-transport-security")) add("hsts-missing", "warning", "No Strict-Transport-Security header, so browsers may still try plain HTTP first.");
  if (!h("x-frame-options") && !/(^|;)\s*frame-ancestors\b/i.test(csp))
    add("clickjacking-unprotected", "warning", "Neither X-Frame-Options nor a CSP frame-ancestors rule is set, so other sites can show this site inside a frame.");
  if (h("x-content-type-options").toLowerCase() !== "nosniff") add("nosniff-missing", "info", "No X-Content-Type-Options: nosniff header.");

  if (https) {
    for (const cookie of setCookies) {
      const [pair, ...attributes] = cookie.split(";");
      const name = pair.split("=")[0].trim();
      if (name && !attributes.some((a) => a.trim().toLowerCase() === "secure"))
        add("cookie-insecure", "warning", `The cookie "${name}" is set without the Secure flag, so it can be sent over plain HTTP.`);
    }
  }

  const versions = [
    ["Server", h("server")],
    ["X-Powered-By", h("x-powered-by")],
  ].filter(([, value]) => VERSION.test(value));
  if (versions.length > 0) add("server-version-exposed", "info", `The response headers reveal software versions: ${versions.map(([k, v]) => `${k}: ${v}`).join(", ")}`);

  return issues;
}
