import { describe, expect, it } from "vitest";
import { SafeFetchError, testOptionsFromEnv, validateUrl } from "@/lib/security/safe-fetch";

function blockedReason(url: string): string {
  try {
    validateUrl(url);
  } catch (e) {
    if (e instanceof SafeFetchError && e.code === "blocked") return e.reason;
    throw e;
  }
  throw new Error(`expected ${url} to be blocked`);
}

describe("validateUrl", () => {
  // Proves: each attack URL is blocked, and for the reason we expect, not by accident.
  it.each([
    ["file:///etc/passwd", /Only http and https/],
    ["ftp://example.com/", /Only http and https/],
    ["javascript:alert(1)", /Only http and https/],
    ["data:text/html,<h1>x</h1>", /Only http and https/],
    ["http://user:pass@example.com/", /username or password/],
    ["http://example.com:8080/", /Port 8080/],
    ["https://example.com:22/", /Port 22/],
    ["http://127.0.0.1/", /127\.0\.0\.1 is not public \(loopback\)/],
    ["http://2130706433/", /127\.0\.0\.1 is not public/], // decimal disguise
    ["http://0x7f000001/", /127\.0\.0\.1 is not public/], // hex disguise
    ["http://127.1/", /127\.0\.0\.1 is not public/], // short-form disguise
    ["http://[::1]/", /::1 is not public/],
    ["http://[::ffff:127.0.0.1]/", /not public \(loopback\)/],
    ["http://169.254.169.254/latest/meta-data/", /linkLocal/],
    ["http://10.0.0.1/", /private/],
    ["http://0.0.0.0/", /unspecified/],
    ["not a url", /Not a valid URL/],
  ])("blocks %s", (url, reason) => {
    expect(blockedReason(url)).toMatch(reason);
  });

  // Proves: the patient test. Normal public URLs pass, including explicit default ports.
  it.each(["https://example.com", "http://example.com:80/x", "https://example.com:443/path?q=1"])(
    "allows %s",
    (url) => {
      expect(validateUrl(url).hostname).toBe("example.com");
    },
  );

  // Proves: allowLoopback opens ONLY loopback; private and metadata addresses stay blocked.
  it("allowLoopback does not open private or metadata ranges", () => {
    const opts = { allowLoopback: true };
    expect(validateUrl("http://127.0.0.1/", opts).hostname).toBe("127.0.0.1");
    expect(() => validateUrl("http://10.0.0.1/", opts)).toThrow(/private/);
    expect(() => validateUrl("http://169.254.169.254/", opts)).toThrow(/linkLocal/);
  });
});

describe("testOptionsFromEnv", () => {
  // Proves: the test escape hatch can never switch on inside a Vercel deployment,
  // and is off unless explicitly requested.
  it("is only active with the flag and outside Vercel", () => {
    expect(testOptionsFromEnv({ AGENT_AUDIT_TEST_ALLOW_LOOPBACK: "1" })).toEqual({ allowLoopback: true, allowAnyPort: true });
    expect(testOptionsFromEnv({ AGENT_AUDIT_TEST_ALLOW_LOOPBACK: "1", VERCEL: "1" })).toEqual({});
    expect(testOptionsFromEnv({})).toEqual({});
    expect(testOptionsFromEnv({ AGENT_AUDIT_TEST_ALLOW_LOOPBACK: "true" })).toEqual({});
  });
});
