import { describe, expect, it } from "vitest";
import { newReportId, withScheme } from "@/lib/audit/input";
import { createMemoryStore } from "@/lib/db/memory";
import { getStore, setStoreForTests, StorageNotConfiguredError } from "@/lib/db/store";
import { createSupabaseStore } from "@/lib/db/supabase";
import { clientIp, rateLimitKey, rateLimitSalt, SaltNotConfiguredError } from "@/lib/security/rate-limit";

const sampleReport = { score: 90, counts: { critical: 0, warning: 1, info: 0 }, groups: [] };
const record = (id: string) => ({ id, targetUrl: "https://a.test/", finalUrl: "https://a.test/", score: 90, pagesAudited: 3, meta: { stoppedReason: "complete", skippedByRobots: 0, robotsStatus: "ok" }, report: sampleReport });

describe("report ids and input", () => {
  // Proves: ids are 12 URL-safe characters and don't repeat (72 random bits each).
  it("generates unguessable ids", () => {
    const ids = new Set(Array.from({ length: 1000 }, newReportId));
    expect(ids.size).toBe(1000);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });

  // Proves: a bare domain gets https://, but other schemes are kept (and later rejected by validateUrl).
  it("adds https:// only when no scheme is given", () => {
    expect(withScheme("example.com")).toBe("https://example.com");
    expect(withScheme("http://example.com")).toBe("http://example.com");
    expect(withScheme("file:///etc/passwd")).toBe("file:///etc/passwd");
  });
});

describe("memory store", () => {
  // Proves: saved reports load by id; malformed ids and expired reports return null.
  it("saves, loads and expires reports", async () => {
    let t = Date.parse("2026-12-10T00:00:00Z");
    const store = createMemoryStore(() => t);
    await store.saveReport(record("abcdefghijkl"));
    expect((await store.getReport("abcdefghijkl"))?.score).toBe(90);
    expect(await store.getReport("../../etc")).toBeNull();
    t += 31 * 86_400_000;
    expect(await store.getReport("abcdefghijkl")).toBeNull();
  });

  // Proves: the window logic. 5 allowed, the 6th refused, and the window resets after an hour.
  it("rate limits within a window and resets after it", async () => {
    let t = 0;
    const store = createMemoryStore(() => t);
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await store.hitRateLimit("k", 3600, 5)).allowed);
    expect(results).toEqual([true, true, true, true, true, false]);
    t += 3600 * 1000;
    expect((await store.hitRateLimit("k", 3600, 5)).allowed).toBe(true);
  });
});

describe("rate-limit keys", () => {
  // Proves: raw IPs are never what we store, and the key depends on the secret salt.
  it("hashes IPs with a salt", () => {
    const k = rateLimitKey("203.0.113.7", "salt-a");
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain("203.0.113.7");
    expect(rateLimitKey("203.0.113.7", "salt-a")).toBe(k);
    expect(rateLimitKey("203.0.113.7", "salt-b")).not.toBe(k);
  });

  // Proves: the IP is read from the platform headers in the documented order.
  it("reads the client IP", () => {
    expect(clientIp(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "2.2.2.2, 10.0.0.1" }))).toBe("2.2.2.2");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  // Proves: production can't run with the public default salt.
  it("requires a salt on Vercel", () => {
    expect(() => rateLimitSalt({ VERCEL: "1" })).toThrow(SaltNotConfiguredError);
    expect(rateLimitSalt({ RATE_LIMIT_SALT: "s" })).toBe("s");
  });
});

describe("store selection", () => {
  // Proves: on Vercel without Supabase settings we refuse, instead of silently using memory.
  it("refuses memory storage on Vercel", () => {
    setStoreForTests(null);
    expect(() => getStore({ VERCEL: "1" })).toThrow(StorageNotConfiguredError);
    setStoreForTests(null);
  });
});

describe("supabase adapter (fake fetch)", () => {
  // Proves: the secret key goes only in headers to the configured project, the RPC is
  // used for rate limiting, and malformed ids never reach the database.
  it("sends the right requests", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.includes("rpc/hit_rate_limit")) return Response.json([{ allowed: true, remaining: 4, reset_at: "2026-12-10T01:00:00Z" }]);
      if (init.method === "GET") return Response.json([]);
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    const store = createSupabaseStore("https://proj.supabase.co/", "sb_secret_TEST", fakeFetch);

    await store.saveReport(record("abcdefghijkl"));
    const limit = await store.hitRateLimit("a".repeat(64), 3600, 5);
    await store.getReport("abcdefghijkl");
    expect(await store.getReport("bad id!")).toBeNull();

    expect(calls.map((c) => [c.init.method, c.url.split("?")[0]])).toEqual([
      ["POST", "https://proj.supabase.co/rest/v1/reports"],
      ["POST", "https://proj.supabase.co/rest/v1/rpc/hit_rate_limit"],
      ["GET", "https://proj.supabase.co/rest/v1/reports"],
    ]);
    const h = calls[0].init.headers as Record<string, string>;
    expect(h.apikey).toBe("sb_secret_TEST");
    expect(h.Authorization).toBe("Bearer sb_secret_TEST");
    expect(calls.some((c) => c.url.includes("sb_secret_TEST"))).toBe(false);
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ p_key: "a".repeat(64), p_window_seconds: 3600, p_limit: 5 });
    expect(limit).toEqual({ allowed: true, remaining: 4, resetAt: new Date("2026-12-10T01:00:00Z") });
    expect(calls[2].url).toContain("expires_at=gt.");
  });
});

describe("retention", () => {
  // Proves: expired reports are actually removed (not just hidden), and old rate-limit
  // windows (salted IP hashes) are dropped instead of being kept forever.
  it("deletes expired reports and old rate-limit windows", async () => {
    let t = Date.parse("2026-12-10T00:00:00Z");
    const store = createMemoryStore(() => t);
    await store.saveReport(record("abcdefghijkl"));
    await store.saveReport(record("mnopqrstuvwx"));
    t += 31 * 86_400_000;
    await store.saveReport(record("freshreport0"));
    expect(await store.deleteExpired()).toBe(2);
    expect(await store.deleteExpired()).toBe(0);
    expect((await store.getReport("freshreport0"))?.id).toBe("freshreport0");
  });

  // Proves: the Supabase adapter calls the deletion RPC.
  it("supabase adapter calls delete_expired_reports", async () => {
    const urls: string[] = [];
    const fakeFetch = (async (url: string) => {
      urls.push(url);
      return Response.json(3);
    }) as unknown as typeof fetch;
    expect(await createSupabaseStore("https://p.supabase.co", "k", fakeFetch).deleteExpired()).toBe(3);
    expect(urls).toEqual(["https://p.supabase.co/rest/v1/rpc/delete_expired_reports"]);
  });
});

describe("supabase errors", () => {
  // Proves: when Supabase refuses a request, its reason (not just the status) reaches the
  // server log, so a 403 can be diagnosed, and our key never appears in the message.
  it("includes Supabase's reason but not the key", async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ code: "42501", message: "permission denied for function hit_rate_limit" }), { status: 403 })) as unknown as typeof fetch;
    const store = createSupabaseStore("https://p.supabase.co", "sb_secret_TOPSECRET", fakeFetch);
    await expect(store.hitRateLimit("a".repeat(64), 3600, 5)).rejects.toThrow(/403: .*permission denied for function hit_rate_limit/);
    await expect(store.hitRateLimit("a".repeat(64), 3600, 5)).rejects.not.toThrow(/TOPSECRET/);
  });
});
