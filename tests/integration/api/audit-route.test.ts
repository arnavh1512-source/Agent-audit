import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/audit/route";
import { createMemoryStore } from "@/lib/db/memory";
import { setStoreForTests } from "@/lib/db/store";
import type { ReportStore } from "@/lib/db/types";
import { startFixtureServer, testResolver, type FixtureServer } from "../../helpers/fixture-server";

// The route builds its own fetch options from the environment (testOptionsFromEnv), and
// the real resolver can't resolve *.test names, so the system DNS lookup is replaced
// with the fixture resolver for this file only.
vi.mock("node:dns", async (orig) => {
  const real = await orig<typeof import("node:dns")>();
  const lookup = async (host: string, opts?: unknown) =>
    host === "internal-db.test" ? [{ address: "10.0.3.7", family: 4 }] : host.endsWith(".test") ? testResolver(host) : real.promises.lookup(host, opts as never);
  return { ...real, default: { ...real, promises: { ...real.promises, lookup } }, promises: { ...real.promises, lookup } };
});

let server: FixtureServer;
let store: ReportStore;
beforeAll(async () => {
  server = await startFixtureServer("clean");
  process.env.AGENT_AUDIT_TEST_ALLOW_LOOPBACK = "1";
});
afterAll(async () => {
  await server.close();
  delete process.env.AGENT_AUDIT_TEST_ALLOW_LOOPBACK;
});
beforeEach(() => {
  store = createMemoryStore();
  setStoreForTests(store);
});
afterEach(() => setStoreForTests(null));

const post = (body: unknown, ip = "198.51.100.1") =>
  POST(new Request("http://localhost/api/audit", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": ip }, body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("POST /api/audit", () => {
  // Proves: the whole flow (validate → rate limit → audit → report → save) works, and
  // the returned id loads the report. The clean fixture's ONLY issue is https-missing,
  // because the fixture server is plain HTTP. That also proves the real API runs the
  // HTTPS check (the pipeline tests switch it off).
  it("audits a site and returns a shareable id", async () => {
    const res = await post({ url: `${server.origin()}/` });
    expect(res.status).toBe(201);
    const { id } = await res.json();
    expect(id).toMatch(/^[A-Za-z0-9_-]{12}$/);
    const saved = await store.getReport(id);
    expect(saved).toMatchObject({ score: 85, pagesAudited: 3, targetUrl: `${server.origin()}/` });
    expect(saved!.report.groups.flatMap((g) => g.entries.map((e) => e.id))).toEqual(["https-missing"]);
  }, 30_000);

  // Proves: the limit is per visitor. The 6th request from one IP is refused with
  // Retry-After, while a different IP still gets through.
  it("rate limits per IP", async () => {
    const ip = "198.51.100.2";
    for (let i = 0; i < 5; i++) await store.hitRateLimit((await import("@/lib/security/rate-limit")).rateLimitKey(ip, "local-development-salt"), 3600, 5);
    const res = await post({ url: `${server.origin()}/` }, ip);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await post({ url: `${server.origin()}/` }, "198.51.100.3")).status).toBe(201);
  }, 30_000);

  // Proves: bad and dangerous input is rejected with a reason BEFORE touching the
  // rate limit (so typos don't burn quota). Even with the test loopback flag on,
  // private and metadata addresses stay blocked.
  it.each([
    [{ url: "http://10.0.0.1/" }, /private/],
    [{ url: "http://169.254.169.254/" }, /linkLocal/],
    [{ url: "file:///etc/passwd" }, /Only http and https/],
    [{}, /expected string|Invalid input/i],
    [{ url: "x".repeat(3000) }, /too long/],
    ["not json", /Send JSON/],
  ])("rejects %j", async (body, message) => {
    const spy = vi.spyOn(store, "hitRateLimit");
    const res = await post(body);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(message);
    expect(spy).not.toHaveBeenCalled();
  });

  // Proves: an unreachable site gets a clear 422, not a fake report.
  it("returns 422 when the site can't be loaded", async () => {
    const res = await post({ url: "http://nothing-here.test:1/" });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/^Couldn't load/);
  });
});

describe("information disclosure and size limits", () => {
  // Proves: a hostname that resolves to a private address is refused WITHOUT revealing
  // that address, so the API can't be used to map internal DNS names.
  it("doesn't reveal what a blocked hostname resolved to", async () => {
    const res = await post({ url: "http://internal-db.test:1/" }, "198.51.100.40");
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error).toContain("private or reserved network address");
    expect(error).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });

  // Proves: oversized bodies are refused before parsing, and the rate limit isn't touched.
  it("rejects bodies over 8 KB", async () => {
    const spy = vi.spyOn(store, "hitRateLimit");
    const res = await post(JSON.stringify({ url: "https://example.com", pad: "x".repeat(9000) }));
    expect(res.status).toBe(413);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("streaming progress", () => {
  const streamPost = (body: unknown, ip: string) =>
    POST(new Request("http://localhost/api/audit", { method: "POST", headers: { "content-type": "application/json", accept: "application/x-ndjson", "x-real-ip": ip }, body: JSON.stringify(body) }));

  // Proves: with the NDJSON Accept header the route streams real progress (crawl, then
  // checks, then saving) and ends with the id of a report that loads.
  it("streams progress then the report id", async () => {
    const res = await streamPost({ url: `${server.origin()}/` }, "198.51.100.60");
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
    const phases = lines.filter((l) => l.type === "progress").map((l) => l.phase);
    expect(phases.filter((p) => p === "crawl")).toHaveLength(3);
    expect(phases.slice(-2)).toEqual(["checks", "saving"]);
    const done = lines.at(-1);
    expect(done.type).toBe("done");
    expect((await store.getReport(done.id))?.pagesAudited).toBe(3);
  }, 30_000);

  // Proves: errors that happen before the audit starts keep their normal status and
  // JSON body even when streaming was requested (no half-open stream).
  it("bad input still gets a plain 400", async () => {
    const res = await streamPost({ url: "http://10.0.0.1/" }, "198.51.100.61");
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  // Proves: an audit that fails mid-way reports the error inside the stream.
  it("streams a start failure as an error line", async () => {
    const res = await streamPost({ url: "http://nothing-here.test:1/" }, "198.51.100.62");
    const last = JSON.parse((await res.text()).trim().split("\n").at(-1)!);
    expect(last).toMatchObject({ type: "error", status: 422 });
  });
});
