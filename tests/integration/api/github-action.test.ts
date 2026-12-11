import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { createMemoryStore } from "@/lib/db/memory";
import { setStoreForTests } from "@/lib/db/store";
import { escapeMarkdown, runAction } from "../../../action/run.mjs";
import { startFixtureServer, testResolver, type FixtureServer } from "../../helpers/fixture-server";

// Same DNS setup as the MCP tests: *.test names resolve to the local fixture server.
vi.mock("node:dns", async (orig) => {
  const real = await orig<typeof import("node:dns")>();
  const lookup = async (host: string, opts?: unknown) => (host.endsWith(".test") ? testResolver(host) : real.promises.lookup(host, opts as never));
  return { ...real, default: { ...real, promises: { ...real.promises, lookup } }, promises: { ...real.promises, lookup } };
});

let faulty: FixtureServer;
beforeAll(async () => {
  faulty = await startFixtureServer("faulty");
  process.env.AGENT_AUDIT_TEST_ALLOW_LOOPBACK = "1";
});
afterAll(async () => {
  await faulty.close();
  delete process.env.AGENT_AUDIT_TEST_ALLOW_LOOPBACK;
});
beforeEach(() => setStoreForTests(createMemoryStore()));
afterEach(() => setStoreForTests(null));

/** The action's HTTP requests go straight to the real MCP route handler (no network). */
const viaRoute = (ip: string) => async (input: string | URL | Request, init?: RequestInit) => {
  const req = new Request(input, init);
  const headers = new Headers(req.headers);
  headers.set("x-real-ip", ip);
  return POST(new Request(req, { headers }));
};

function harness(inputs: Record<string, string>, fetchImpl: typeof fetch) {
  const outputs: Record<string, string> = {};
  const summary: string[] = [];
  const logs: string[] = [];
  const run = () =>
    runAction({
      inputs: { server: "http://localhost", "fail-on": "critical", "fail-on-error": "false", ...inputs },
      fetch: fetchImpl,
      setOutput: (k: string, v: string) => void (outputs[k] = v),
      writeSummary: (md: string) => void summary.push(md),
      log: (line: string) => void logs.push(line),
    });
  return { run, outputs, summary, logs };
}

describe("GitHub Action (spec 18)", () => {
  // Proves (T1): end to end through the real MCP route, the action fails the build on
  // critical issues and its outputs match the audit.
  it("fails on critical issues and sets outputs", async () => {
    const h = harness({ url: `${faulty.origin()}/` }, viaRoute("198.51.100.30") as typeof fetch);
    expect(await h.run()).toBe(1);
    expect(Number(h.outputs.critical)).toBeGreaterThan(0);
    expect(Number(h.outputs.score)).toBeLessThan(100);
    expect(h.outputs["report-url"]).toMatch(/\/report\/[A-Za-z0-9_-]{12}$/);
    expect(h.summary.join("\n")).toContain("Agent Audit");
  }, 60_000);

  // Proves (T3): with fail-on: never, even a site with critical issues passes, and the
  // summary is still written. The threshold decides, not the issues alone.
  it("respects fail-on: never", async () => {
    const never = harness({ url: `${faulty.origin()}/`, "fail-on": "never" }, viaRoute("198.51.100.31") as typeof fetch);
    expect(await never.run()).toBe(0);
    expect(never.summary.length).toBe(1);
  }, 60_000);

  // Proves (T2): a site whose only issue is below the threshold passes. A fake server
  // returns a report with warnings but no critical issues.
  it("passes when issues are below the threshold", async () => {
    const report = { score: 95, band: "Good", reportUrl: "https://x/report/AAAAAAAAAAAA", counts: { critical: 0, warning: 1, info: 2 }, pagesAudited: 3, issues: [{ id: "csp-missing", severity: "warning", title: "No Content Security Policy", affected: [{ url: "u", detail: "d" }] }] };
    const fake = (async () => Response.json({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "ok" }], structuredContent: report } })) as typeof fetch;
    expect(await harness({ url: "https://site.example" }, fake).run()).toBe(0);
    expect(await harness({ url: "https://site.example", "fail-on": "warning" }, fake).run()).toBe(1);
  });

  // Proves (T4): an outage or rate limit is a warning by default (no red build), and a
  // failure only when fail-on-error is true.
  it("treats server errors as warnings unless asked", async () => {
    const limited = (async () => Response.json({ jsonrpc: "2.0", id: 1, result: { isError: true, content: [{ type: "text", text: "You've run 5 audits this hour. Try again in 40 minutes." }] } })) as typeof fetch;
    const soft = harness({ url: "https://site.example" }, limited);
    expect(await soft.run()).toBe(0);
    expect(soft.logs.join("\n")).toMatch(/::warning::.*5 audits this hour/);
    expect(await harness({ url: "https://site.example", "fail-on-error": "true" }, limited).run()).toBe(1);
    const down = (async () => new Response("bad gateway", { status: 502 })) as typeof fetch;
    expect(await harness({ url: "https://site.example" }, down).run()).toBe(0);
  });

  // Proves (T5): text from the audited site can't inject HTML or break the Markdown table
  // in the job summary.
  it("escapes website text in the summary", async () => {
    expect(escapeMarkdown('<img src=x onerror="alert(1)"> | a`b*[c](d)')).toBe("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; \\| a\\`b\\*\\[c\\](d)");
    const report = { score: 50, band: "Poor", reportUrl: "https://x/report/AAAAAAAAAAAA", counts: { critical: 1, warning: 0, info: 0 }, pagesAudited: 1, issues: [{ id: "x", severity: "critical", title: "<script>alert(1)</script> | pwn", affected: [{ url: "u", detail: "d" }] }] };
    const fake = (async () => Response.json({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "ok" }], structuredContent: report } })) as typeof fetch;
    const h = harness({ url: "https://site.example" }, fake);
    await h.run();
    const md = h.summary.join("\n");
    expect(md).not.toContain("<script>");
    expect(md).toContain("&lt;script&gt;alert(1)&lt;/script&gt; \\| pwn");
  });

  // Proves: bad inputs are rejected clearly before any request is made.
  it("validates inputs", async () => {
    const spy = vi.fn();
    const h = harness({ url: "", "fail-on": "sometimes" }, spy as unknown as typeof fetch);
    expect(await h.run()).toBe(1);
    expect(spy).not.toHaveBeenCalled();
    expect(h.logs.join("\n")).toMatch(/::error::/);
  });
});

describe("GitHub Action: score drops (spec 26)", () => {
  const result = (score: number, changes?: { previousScore: number; scoreChange: number }) =>
    (async () =>
      Response.json({
        jsonrpc: "2.0",
        id: 1,
        result: {
          structuredContent: {
            reportId: "abcdefghijkl", reportUrl: "https://x.test/report/abcdefghijkl", site: "https://s.test/", score, band: "Good", pagesAudited: 1,
            counts: { critical: 0, warning: 0, info: 0 }, issues: [],
            ...(changes ? { changes: { previousId: "prevprevprev", previousDate: "2026-12-04T00:00:00.000Z", newIssues: [], fixedIssues: [], ...changes } } : {}),
          },
        },
      })) as unknown as typeof fetch;

  // Proves (T7): with fail-on-score-drop, a lower score than last time fails the step with the
  // previous and new scores; a rise, no history, or the default setting all pass.
  it("fails only when asked and the score dropped", async () => {
    const drop = harness({ url: "https://s.test/", "fail-on-score-drop": "true" }, result(79, { previousScore: 84, scoreChange: -5 }));
    expect(await drop.run()).toBe(1);
    expect(drop.logs).toContain("::error::Score dropped from 84 to 79 since the last audit (2026-12-04). See https://x.test/report/abcdefghijkl");
    expect(drop.outputs["score-change"]).toBe("-5");
    expect(drop.summary.join("\n")).toContain("Since the last audit (2026-12-04, 84/100): score -5, 0 fixed, 0 new.");

    expect(await harness({ url: "https://s.test/", "fail-on-score-drop": "true" }, result(90, { previousScore: 84, scoreChange: 6 })).run()).toBe(0);
    const first = harness({ url: "https://s.test/", "fail-on-score-drop": "true" }, result(79));
    expect(await first.run()).toBe(0);
    expect(first.outputs["score-change"]).toBe("");
    expect(await harness({ url: "https://s.test/" }, result(79, { previousScore: 84, scoreChange: -5 })).run()).toBe(0);
  });

  // Proves (T4): end to end through the real MCP route, a site's second audit carries the
  // changes since its first (same problems here, so score unchanged); the first has none.
  it("reports changes since the previous audit of the same site", async () => {
    const first = harness({ url: `${faulty.origin()}/` }, viaRoute("198.51.100.40") as typeof fetch);
    await first.run();
    expect(first.outputs["score-change"]).toBe("");
    const second = harness({ url: `${faulty.origin()}/` }, viaRoute("198.51.100.40") as typeof fetch);
    await second.run();
    expect(second.outputs["score-change"]).toBe("0");
    expect(second.summary.join("\n")).toMatch(/Since the last audit \(\d{4}-\d\d-\d\d, \d+\/100\): score unchanged, 0 fixed, 0 new\./);
  }, 120_000);
});
