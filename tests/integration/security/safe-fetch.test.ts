import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeFetch, SafeFetchError, USER_AGENT, type Resolver } from "@/lib/security/safe-fetch";

// A real local HTTP server, so redirects, timeouts and size limits are exercised over HTTP.
let server: http.Server;
let port: number;
let lastUserAgent = "";

beforeAll(async () => {
  server = http.createServer((req, res) => {
    lastUserAgent = req.headers["user-agent"] ?? "";
    const path = req.url ?? "/";
    const redirect = (to: string) => res.writeHead(302, { location: to }).end();
    if (path === "/ok") return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<h1>Hello</h1>");
    if (path === "/r1") return redirect("/r2");
    if (path === "/r2") return redirect("/ok");
    if (path === "/loop-a") return redirect("/loop-b");
    if (path === "/loop-b") return redirect("/loop-a");
    if (path.startsWith("/chain/")) return redirect(`/chain/${Number(path.split("/")[2]) + 1}`);
    if (path === "/to-metadata") return redirect("http://169.254.169.254/latest/meta-data/");
    if (path === "/to-private-host") return redirect(`http://internal.test:${port}/ok`);
    if (path === "/slow") return void setTimeout(() => res.writeHead(200).end("late"), 2_000);
    if (path === "/big") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end("x".repeat(3_000_000));
    }
    if (path === "/image") return res.writeHead(200, { "content-type": "image/png" }).end(Buffer.alloc(1000));
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

// Fake DNS: "site.test" → our local server; "internal.test" → a private address.
const resolver: Resolver = async (host) => {
  if (host === "site.test") return [{ address: "127.0.0.1", family: 4 }];
  if (host === "internal.test") return [{ address: "10.0.0.5", family: 4 }];
  if (host === "mixed.test") return [{ address: "127.0.0.1", family: 4 }, { address: "192.168.0.10", family: 4 }];
  throw Object.assign(new Error(`ENOTFOUND ${host}`), { code: "ENOTFOUND" });
};
const testOpts = { allowLoopback: true, allowAnyPort: true, resolver };
const site = (path: string) => `http://site.test:${port}${path}`;

async function fetchError(url: string, opts = {}): Promise<SafeFetchError> {
  try {
    await safeFetch(url, { ...testOpts, ...opts });
  } catch (e) {
    if (e instanceof SafeFetchError) return e;
    throw e;
  }
  throw new Error(`expected ${url} to fail`);
}

describe("safeFetch", () => {
  // Proves: the patient test over real HTTP. A normal page is fetched, and the
  // server receives our honest user agent.
  it("fetches a normal page and identifies itself", async () => {
    const res = await safeFetch(site("/ok"), testOpts);
    expect(res.status).toBe(200);
    expect(res.body).toBe("<h1>Hello</h1>");
    expect(res.redirects).toEqual([]);
    expect(lastUserAgent).toBe(USER_AGENT);
  });

  // Proves: redirects are followed AND every hop is recorded (needed for the redirect-chain check).
  it("follows and records a redirect chain", async () => {
    const res = await safeFetch(site("/r1"), testOpts);
    expect(res.url).toBe(site("/ok"));
    expect(res.redirects).toEqual([
      { url: site("/r1"), status: 302 },
      { url: site("/r2"), status: 302 },
    ]);
  });

  // Proves: a loop is detected as a loop (not as a timeout or a generic failure).
  it("detects a redirect loop", async () => {
    const err = await fetchError(site("/loop-a"));
    expect(err.code).toBe("redirect_loop");
    expect(err.redirects.map((h) => h.url)).toEqual([site("/loop-a"), site("/loop-b")]);
  });

  // Proves: the hop limit holds at exactly 5 (a 6th redirect fails).
  it("stops after 5 redirects", async () => {
    const err = await fetchError(site("/chain/0"));
    expect(err.code).toBe("too_many_redirects");
    expect(err.redirects).toHaveLength(6);
  });

  // Proves: every redirect hop is re-validated. A local "public" page redirecting
  // to the cloud metadata IP is blocked at the hop, even with allowLoopback on.
  it("blocks a redirect to the metadata address", async () => {
    const err = await fetchError(site("/to-metadata"));
    expect(err.code).toBe("blocked");
    expect(err.reason).toMatch(/169\.254\.169\.254.*linkLocal/);
    expect(err.redirects).toEqual([{ url: site("/to-metadata"), status: 302 }]);
  });

  // Proves: a redirect to a hostname that RESOLVES to a private IP is blocked by
  // the DNS check (the name itself looks harmless).
  it("blocks a redirect to a host that resolves to a private address", async () => {
    const err = await fetchError(site("/to-private-host"));
    expect(err.code).toBe("blocked");
    expect(err.reason).toMatch(/internal\.test resolves to non-public address 10\.0\.0\.5/);
  });

  // Proves: if ANY address of a host is private, the whole host is blocked.
  it("blocks a host with one private address among several", async () => {
    const err = await fetchError(`http://mixed.test:${port}/ok`);
    expect(err.code).toBe("blocked");
    expect(err.reason).toMatch(/192\.168\.0\.10/);
  });

  // Proves: DNS pinning. The resolver gives a different answer on every call. The
  // fetch succeeds with exactly ONE lookup, so the address that was checked is the
  // address that was used. A "check, then look up again to connect" design would
  // make a second call here and get the private answer.
  it("looks up DNS exactly once per connection (no rebinding window)", async () => {
    let calls = 0;
    const rebinding: Resolver = async () => {
      calls++;
      return calls === 1 ? [{ address: "127.0.0.1", family: 4 }] : [{ address: "10.0.0.9", family: 4 }];
    };
    const res = await safeFetch(`http://rebind.test:${port}/ok`, { ...testOpts, resolver: rebinding });
    expect(res.status).toBe(200);
    expect(calls).toBe(1);
  });

  // Proves: without the test-only option, loopback is blocked even through DNS.
  it("blocks loopback by DNS when allowLoopback is off", async () => {
    const err = await fetchError(site("/ok"), { allowLoopback: false });
    expect(err.code).toBe("blocked");
    expect(err.reason).toMatch(/127\.0\.0\.1 \(loopback\)/);
  });

  // Proves: a slow server cannot hold the request open past the timeout.
  it("times out slow servers", async () => {
    const err = await fetchError(site("/slow"), { timeoutMs: 300 });
    expect(err.code).toBe("timeout");
  });

  // Proves: the size cap stops reading at the limit and says so.
  it("caps the response size", async () => {
    const res = await safeFetch(site("/big"), { ...testOpts, maxBytes: 1_000_000 });
    expect(res.truncated).toBe(true);
    expect(res.body.length).toBe(1_000_000);
  });

  // Proves: non-text responses (images) are not downloaded into memory.
  it("does not read non-text bodies", async () => {
    const res = await safeFetch(site("/image"), testOpts);
    expect(res.status).toBe(200);
    expect(res.body).toBe("");
  });
});
