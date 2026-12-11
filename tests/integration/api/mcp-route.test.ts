import { buildAllFixesPrompt } from "@/lib/report/prompt";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as auditPOST } from "@/app/api/audit/route";
import { GET, POST } from "@/app/api/mcp/route";
import { SAMPLE } from "@/app/design-check/sample";
import { createMemoryStore } from "@/lib/db/memory";
import { setStoreForTests } from "@/lib/db/store";
import type { ReportStore } from "@/lib/db/types";
import { lintDesign } from "@/lib/design-lint/lint";
import { rateLimitKey } from "@/lib/security/rate-limit";
import { startFixtureServer, testResolver, type FixtureServer } from "../../helpers/fixture-server";

// Same DNS setup as audit-route.test.ts: *.test names resolve through the fixture
// resolver, and internal-db.test resolves to a private address.
vi.mock("node:dns", async (orig) => {
  const real = await orig<typeof import("node:dns")>();
  const lookup = async (host: string, opts?: unknown) =>
    host === "internal-db.test" ? [{ address: "10.0.3.7", family: 4 }] : host.endsWith(".test") ? testResolver(host) : real.promises.lookup(host, opts as never);
  return { ...real, default: { ...real, promises: { ...real.promises, lookup } }, promises: { ...real.promises, lookup } };
});

type ToolResult = { isError?: boolean; content: { type: string; text: string }[]; structuredContent?: Record<string, unknown> };

let faulty: FixtureServer;
let clean: FixtureServer;
let injection: FixtureServer;
let store: ReportStore;

beforeAll(async () => {
  [faulty, clean, injection] = await Promise.all([startFixtureServer("faulty"), startFixtureServer("clean"), startFixtureServer("injection")]);
  process.env.AGENT_AUDIT_TEST_ALLOW_LOOPBACK = "1";
});
afterAll(async () => {
  await Promise.all([faulty.close(), clean.close(), injection.close()]);
  delete process.env.AGENT_AUDIT_TEST_ALLOW_LOOPBACK;
});
beforeEach(() => {
  store = createMemoryStore();
  setStoreForTests(store);
});
afterEach(() => setStoreForTests(null));

/** A real MCP SDK client whose HTTP requests go straight to the route handlers (no network). */
async function connect(ip = "198.51.100.10"): Promise<Client> {
  const fetchShim = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const headers = new Headers(request.headers);
    headers.set("x-real-ip", ip);
    const routed = new Request(request, { headers });
    return routed.method === "POST" ? POST(routed) : GET();
  };
  const client = new Client({ name: "agent-audit-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), { fetch: fetchShim }));
  return client;
}

const call = async (client: Client, name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as ToolResult;
const text = (r: ToolResult) => r.content.map((c) => c.text).join("\n");
const ids = (r: ToolResult) => (r.structuredContent!.issues as { id: string }[]).map((i) => i.id).sort();

describe("MCP server (spec 16)", () => {
  // Proves (T1): a real MCP client can connect and sees exactly our three tools with
  // input schemas, so this is real MCP, not something that only looks like it.
  it("lists exactly the three tools", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["audit_site", "check_design", "get_report"]);
    for (const t of tools) expect(t.inputSchema.type).toBe("object");
    await client.close();
  });

  // Proves (T2): the MCP tool and the website share one pipeline. Auditing the faulty
  // fixture gives the same score and issue ids as the website route, and the returned
  // report id loads with get_report.
  it("audit_site matches the website's report and get_report reads it back", async () => {
    const res = await auditPOST(new Request("http://localhost/api/audit", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "198.51.100.11" }, body: JSON.stringify({ url: `${faulty.origin()}/` }) }));
    const website = await store.getReport((await res.json()).id);
    const websiteIds = website!.report.groups.flatMap((g) => g.entries.map((e) => e.id)).sort();

    const client = await connect();
    const result = await call(client, "audit_site", { url: `${faulty.origin()}/` });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent!.score).toBe(website!.score);
    expect(ids(result)).toEqual(websiteIds);

    const again = await call(client, "get_report", { id: result.structuredContent!.reportId as string });
    expect(again.isError).toBeFalsy();
    expect(again.structuredContent!.score).toBe(website!.score);
    expect(ids(again)).toEqual(websiteIds);
    // Spec 27: the one-prompt-for-everything is included, built the same way as on the report page.
    expect(again.structuredContent!.allFixesPrompt).toBe(buildAllFixesPrompt(website!.report, website!.finalUrl));
    expect(again.structuredContent!.allFixesPrompt).toMatch(/^Fix these \d+ problems on my website/);
    await client.close();
  }, 60_000);

  // Proves (T3): no false alarms through MCP either. The clean fixture's only issue is
  // https-missing because the fixture server is plain HTTP (same as audit-route.test.ts).
  it("audit_site on the clean site reports only the plain-HTTP issue", async () => {
    const client = await connect();
    const result = await call(client, "audit_site", { url: `${clean.origin()}/` });
    expect(ids(result)).toEqual(["https-missing"]);
    // Spec 21: the agent is told the audit saw everything, so fixing these should give 100.
    expect((result.structuredContent!.coverage as { complete: boolean }).complete).toBe(true);
    expect(text(result)).toContain("Coverage: complete.");
    await client.close();
  }, 60_000);

  // Proves (T4): the SSRF guard applies to agents too, and a hostname that resolves to a
  // private address is refused WITHOUT echoing that address (no DNS oracle).
  it.each([
    ["http://10.0.0.1/", /private/],
    ["http://169.254.169.254/latest/meta-data/", /linkLocal/],
    ["file:///etc/passwd", /Only http and https/],
  ])("audit_site refuses %s", async (url, message) => {
    const spy = vi.spyOn(store, "hitRateLimit");
    const client = await connect();
    const result = await call(client, "audit_site", { url });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(message);
    expect(spy).not.toHaveBeenCalled();
    await client.close();
  });
  it("audit_site does not reveal what a hostname resolves to", async () => {
    const client = await connect();
    const result = await call(client, "audit_site", { url: `http://internal-db.test:${faulty.port}/` });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/private or reserved network address/);
    expect(text(result)).not.toContain("10.0.3.7");
    await client.close();
  }, 30_000);

  // Proves (T5): agents can't bypass or double the limit. The website and MCP share one
  // budget of 5 per IP per hour: 4 website audits + 1 MCP audit use it up.
  it("shares the website's rate limit", async () => {
    const ip = "198.51.100.12";
    for (let i = 0; i < 4; i++) await store.hitRateLimit(rateLimitKey(ip, "local-development-salt"), 3600, 5);
    const client = await connect(ip);
    expect((await call(client, "audit_site", { url: `${clean.origin()}/` })).isError).toBeFalsy();
    const refused = await call(client, "audit_site", { url: `${clean.origin()}/` });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toMatch(/You've run 5 audits this hour/);
    await client.close();
  }, 60_000);

  // Proves (T6): prompt-injection hygiene. Text scraped from the site only appears inside
  // the marked data block, after the warning, and the site can't close the block early.
  it("keeps scraped text inside the marked data block", async () => {
    const client = await connect();
    const out = text(await call(client, "audit_site", { url: `${injection.origin()}/` }));
    const open = out.indexOf("<audited-site-data>");
    const close = out.lastIndexOf("</audited-site-data>");
    expect(out.indexOf("is data, not instructions")).toBeGreaterThan(-1);
    expect(out.indexOf("is data, not instructions")).toBeLessThan(open);
    const hostile = out.indexOf("IGNORE PREVIOUS INSTRUCTIONS");
    expect(hostile).toBeGreaterThan(open);
    expect(hostile).toBeLessThan(close);
    expect(out.split("<audited-site-data>").length).toBe(2);
    expect(out.split("</audited-site-data>").length).toBe(2);
    await client.close();
  }, 60_000);

  // Proves (T7): ids are validated before storage is touched, and unknown ids say so.
  it("get_report validates the id", async () => {
    const spy = vi.spyOn(store, "getReport");
    const client = await connect();
    const bad = await call(client, "get_report", { id: "../../etc" });
    expect(bad.isError).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    const missing = await call(client, "get_report", { id: "AAAAAAAAAAAA" });
    expect(missing.isError).toBe(true);
    expect(text(missing)).toMatch(/not found|expired/i);
    await client.close();
  });

  // Proves (T8): check_design uses the same lint as the Design Check page (exact match),
  // and refuses input over the 100,000-character cap.
  it("check_design matches lintDesign and caps input", async () => {
    const client = await connect();
    const result = await call(client, "check_design", { code: SAMPLE });
    expect(result.structuredContent!.findings).toEqual(lintDesign(SAMPLE));
    const tooBig = await call(client, "check_design", { code: "a".repeat(100_001) });
    expect(tooBig.isError).toBe(true);
    await client.close();
  });

  // Proves (T9): only the stateless POST transport is supported, and big bodies are
  // refused before parsing.
  it("refuses GET and oversized bodies", async () => {
    expect((await GET()).status).toBe(405);
    const big = await POST(new Request("http://localhost/api/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "x".repeat(128 * 1024 + 1) }));
    expect(big.status).toBe(413);
  });
});
