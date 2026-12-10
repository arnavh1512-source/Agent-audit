import { describe, expect, it } from "vitest";
import { jsonLdScript, siteUrl } from "@/lib/site";

describe("siteUrl", () => {
  // Proves: production canonicals and the sitemap use the real domain, with an explicit override first.
  it("prefers NEXT_PUBLIC_SITE_URL, then the Vercel production URL, then localhost", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "https://agentaudit.example/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://agentaudit.example");
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "agent-audit.vercel.app" })).toBe("https://agent-audit.vercel.app");
    expect(siteUrl({})).toBe("http://localhost:3000");
  });
});

describe("jsonLdScript", () => {
  // Proves: a "</script>" inside data can't break out of the JSON-LD script tag, and the
  // output is still valid JSON that parses back to the same value.
  it("escapes < so the script tag can't be closed early", () => {
    const data = { name: "</script><script>alert(1)</script>" };
    const out = jsonLdScript(data);
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual(data);
  });
});
