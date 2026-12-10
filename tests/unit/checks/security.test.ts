import { describe, expect, it } from "vitest";
import { parsePage } from "@/lib/checks/parse";
import { findSecrets, mask, securityHeaderIssues, securityPageIssues } from "@/lib/checks/security";

// Fake secrets are assembled from pieces at runtime, so no literal that looks like a real
// key is committed (GitHub's push protection and secret scanners would rightly flag one).
const j = (...parts: string[]) => parts.join("");
const b64url = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const jwt = (payload: unknown) => `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(payload)}.${"s".repeat(43)}`;

const SECRETS = {
  stripe: j("sk", "_live_", "51Hx", "A".repeat(20), "9xQ2"),
  openai: j("sk", "-proj-", "Ab3".repeat(15), "Zz99"),
  anthropic: j("sk", "-ant-", "api03-", "Kq7".repeat(30), "Yy88"),
  aws: j("AK", "IA", "ABCDEFGH", "IJKLMNOP"),
  github: j("gh", "p_", "R".repeat(32), "abcd"),
  slack: j("xo", "xb-", "1234567890", "-", "abcdefghijkl"),
  privateKey: j("-----BEGIN ", "RSA ", "PRIVATE KEY-----"),
  supabaseServiceRole: jwt({ iss: "supabase", ref: "abcdefghijklmnop", role: j("service", "_role"), iat: 1700000000 }),
  supabaseSecret: j("sb", "_secret_", "Mx".repeat(12), "Qw12"),
};

describe("findSecrets / mask", () => {
  // Proves: masking keeps only the first 4 and last 4 characters, so a shared report can
  // never be used to recover the key.
  it("masks to first 4 and last 4", () => {
    expect(mask("abcdefghijkl")).toBe("abcd…ijkl");
  });

  // Proves (T1): each known secret format is detected once, by kind, already masked.
  it("finds every known secret format, masked", () => {
    const text = Object.values(SECRETS).join("\n");
    const found = findSecrets(text);
    expect(found.map((s) => s.kind).sort()).toEqual(
      ["AWS access key id", "Anthropic API key", "GitHub token", "OpenAI API key", "Slack token", "Stripe live secret key", "Supabase secret key", "Supabase service_role key", "private key"].sort(),
    );
    for (const s of found) expect(Object.values(SECRETS)).not.toContain(s.masked);
    expect(found.find((s) => s.kind === "Stripe live secret key")!.masked).toBe(`${SECRETS.stripe.slice(0, 4)}…${SECRETS.stripe.slice(-4)}`);
  });

  // Proves (T2): values that are public by design, or test-mode, are NOT flagged.
  it("ignores look-alikes that are meant to be public", () => {
    const text = [
      j("sk", "_test_", "B".repeat(30)), // Stripe test key
      j("pk", "_live_", "C".repeat(30)), // Stripe publishable key (public by design)
      jwt({ iss: "supabase", ref: "abcdefghijklmnop", role: "anon", iat: 1700000000 }), // Supabase anon key
      j("sb", "_publishable_", "D".repeat(30)),
      "const secret = process.env.SECRET_KEY; // the word secret alone",
      "AKIA-not-a-key",
    ].join("\n");
    expect(findSecrets(text)).toEqual([]);
  });
});

describe("securityPageIssues", () => {
  const page = (html: string, url = "https://site.test/") => parsePage(`<!doctype html><html><head><title>T</title></head><body>${html}</body></html>`, url);

  // Proves (T1): a page leaking secrets in an inline script gets one critical issue per
  // secret, and the FULL key appears nowhere in the parsed page data or the issues.
  it("reports leaked secrets without repeating them", () => {
    const p = page(`<script>window.cfg = { stripe: "${SECRETS.stripe}", gh: "${SECRETS.github}", again: "${SECRETS.stripe}" }</script>`);
    const issues = securityPageIssues(p);
    expect(issues.map((i) => [i.id, i.severity, i.detail])).toEqual([
      ["secret-exposed", "critical", `A Stripe live secret key is visible in the page source: ${mask(SECRETS.stripe)}`],
      ["secret-exposed", "critical", `A GitHub token is visible in the page source: ${mask(SECRETS.github)}`],
    ]);
    const everything = JSON.stringify({ p, issues });
    expect(everything).not.toContain(SECRETS.stripe);
    expect(everything).not.toContain(SECRETS.github);
  });

  // Proves (T3): only http:// subresources on an HTTPS page count; https, protocol-relative
  // and relative ones don't, and plain links (<a href>) aren't subresources.
  it("finds mixed content exactly", () => {
    const p = page(`
      <script src="http://cdn.example/app.js"></script>
      <img src="http://img.example/a.png" alt="a">
      <img src="https://img.example/b.png" alt="b">
      <img src="//img.example/c.png" alt="c">
      <img src="/d.png" alt="d">
      <a href="http://elsewhere.example/">a plain link is fine</a>`);
    // One issue per insecure resource (spec 21: no cut-off lists).
    expect(securityPageIssues(p).map((i) => [i.id, i.detail])).toEqual([
      ["mixed-content", "This HTTPS page loads http://cdn.example/app.js over plain HTTP."],
      ["mixed-content", "This HTTPS page loads http://img.example/a.png over plain HTTP."],
    ]);
    // The same page on plain HTTP: mixed content doesn't apply.
    expect(securityPageIssues(page(`<script src="http://cdn.example/app.js"></script>`, "http://site.test/")).filter((i) => i.id === "mixed-content")).toEqual([]);
  });

  // Proves (T4): password fields on HTTP pages and forms posting to http:// from HTTPS are
  // flagged; a relative action on HTTPS is fine.
  it("finds insecure forms exactly", () => {
    expect(securityPageIssues(page(`<form><input type="password" name="p"></form>`, "http://site.test/login")).map((i) => [i.id, i.severity, i.detail])).toEqual([
      ["insecure-form", "critical", "A password field is on a page served over plain HTTP, so passwords are sent unencrypted."],
    ]);
    expect(securityPageIssues(page(`<form action="http://site.test/subscribe"><input name="e"></form>`)).map((i) => [i.id, i.detail])).toEqual([
      ["insecure-form", "A form on this HTTPS page submits to plain HTTP: http://site.test/subscribe"],
    ]);
    expect(securityPageIssues(page(`<form action="/login"><input type="password" name="p"></form>`))).toEqual([]);
  });
});

describe("securityHeaderIssues", () => {
  const good = {
    "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
    "strict-transport-security": "max-age=63072000",
    "x-content-type-options": "nosniff",
  };
  const run = (url: string, headers: Record<string, string>, setCookies: string[] = []) => securityHeaderIssues({ url, headers, setCookies });
  const rows = (issues: ReturnType<typeof run>) => issues.map((i) => [i.id, i.severity]);

  // Proves (T5): with no security headers, exactly the four header issues appear on HTTPS.
  it("reports every missing header on HTTPS", () => {
    expect(rows(run("https://site.test/", {}))).toEqual([
      ["csp-missing", "warning"],
      ["hsts-missing", "warning"],
      ["clickjacking-unprotected", "warning"],
      ["nosniff-missing", "info"],
    ]);
  });

  // Proves (T5): a complete header set produces nothing, X-Frame-Options alone also
  // prevents clickjacking, and HSTS isn't required on a plain-HTTP site.
  it("is silent when headers are right", () => {
    expect(run("https://site.test/", good)).toEqual([]);
    expect(rows(run("https://site.test/", { ...good, "content-security-policy": "default-src 'self'", "x-frame-options": "DENY" }))).toEqual([]);
    expect(rows(run("http://site.test/", { "content-security-policy": "default-src 'self'; frame-ancestors 'self'", "x-content-type-options": "nosniff" }))).toEqual([]);
  });

  // Proves (T6): a cookie without Secure on HTTPS is reported by NAME only (never its value);
  // a Secure cookie (any capitalisation) is fine; cookies aren't judged on plain HTTP.
  it("checks cookies without printing values", () => {
    const issues = run("https://site.test/", good, ["session=SUPERSECRETVALUE; Path=/; HttpOnly", "pref=dark; Path=/; secure"]);
    expect(issues.map((i) => [i.id, i.detail])).toEqual([["cookie-insecure", 'The cookie "session" is set without the Secure flag, so it can be sent over plain HTTP.']]);
    expect(JSON.stringify(issues)).not.toContain("SUPERSECRETVALUE");
    expect(run("http://site.test/", { ...good }, ["session=x"]).filter((i) => i.id === "cookie-insecure")).toEqual([]);
  });

  // Proves: only headers that reveal a VERSION number are reported; a bare name is fine.
  it("reports server versions, not server names", () => {
    expect(run("https://site.test/", { ...good, server: "nginx/1.18.0", "x-powered-by": "PHP/7.4.3" }).map((i) => i.detail)).toEqual([
      'The response headers reveal software versions: Server: nginx/1.18.0, X-Powered-By: PHP/7.4.3',
    ]);
    expect(run("https://site.test/", { ...good, server: "Vercel" })).toEqual([]);
  });
});
