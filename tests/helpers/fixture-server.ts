/**
 * Serves a fixture website from tests/fixtures/sites/<name>/ over real HTTP.
 * - "/about" → about.html, "/blog/" → blog/index.html, plain files by extension.
 * - "{{PORT}}" inside HTML/XML/TXT files is replaced with the server's port, so
 *   fixtures can contain absolute links to other test hostnames. When the request's
 *   Host is 127.0.0.1:<port>, "site.test:<port>" is rewritten to that host.
 * - Optional _config.json: { "headers": {...sent on every response}, "routes": { "/path": { status, redirect, delayMs, headers, bytes } } }
 *   "bytes" serves a made-up image of that many bytes with its Content-Length (no big files in the repo).
 * - Records every request path and the maximum number of requests in flight.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

type RouteConfig = { status?: number; redirect?: string; delayMs?: number; headers?: Record<string, string>; bytes?: number };

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".pdf": "application/pdf",
  ".png": "image/png",
};

export type FixtureServer = {
  port: number;
  origin: (host?: string) => string;
  requests: string[];
  maxInFlight: () => number;
  close: () => Promise<void>;
};

export const FIXTURES_DIR = path.resolve(import.meta.dirname, "../fixtures/sites");

export async function startFixtureServer(site: string, listenPort = 0): Promise<FixtureServer> {
  const root = path.join(FIXTURES_DIR, site);
  const configPath = path.join(root, "_config.json");
  const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, "utf8")) : {};
  const routes: Record<string, RouteConfig> = config.routes ?? {};
  const siteHeaders: Record<string, string> = config.headers ?? {};
  const requests: string[] = [];
  let inFlight = 0;
  let max = 0;
  let port = 0;

  const resolveFile = (urlPath: string): string | null => {
    const clean = decodeURIComponent(urlPath.split("?")[0]);
    const candidates = clean.endsWith("/")
      ? [path.join(root, clean, "index.html")]
      : [path.join(root, clean), path.join(root, `${clean}.html`)];
    for (const c of candidates) {
      if (!c.startsWith(root)) return null; // no path traversal out of the fixture
      if (existsSync(c) && statSync(c).isFile() && !path.basename(c).startsWith("_")) return c;
    }
    return null;
  };

  const server = http.createServer(async (req, res) => {
    const urlPath = req.url ?? "/";
    requests.push(urlPath);
    inFlight++;
    max = Math.max(max, inFlight);
    try {
      const route = routes[urlPath.split("?")[0]] ?? {};
      if (route.delayMs) await new Promise((r) => setTimeout(r, route.delayMs));
      if (route.redirect) {
        res.writeHead(route.status ?? 301, { ...siteHeaders, location: route.redirect.replaceAll("{{PORT}}", String(port)), ...route.headers });
        return void res.end();
      }
      if (route.bytes) {
        res.writeHead(200, { ...siteHeaders, "content-type": "image/png", "content-length": String(route.bytes) });
        return void res.end(req.method === "HEAD" ? undefined : Buffer.alloc(route.bytes));
      }
      const file = resolveFile(urlPath);
      if (!file || (route.status && route.status >= 400)) {
        const status = route.status && route.status >= 400 ? route.status : 404;
        res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
        return void res.end(`<!doctype html><title>Error ${status}</title><h1>Error ${status}</h1>`);
      }
      const ext = path.extname(file);
      const type = TYPES[ext] ?? "application/octet-stream";
      let body: Buffer | string = readFileSync(file);
      if (/^(text|application\/xml)/.test(type)) {
        body = body.toString("utf8").replaceAll("{{PORT}}", String(port));
        // Requested as 127.0.0.1:<port> (Playwright e2e, where the app can't resolve
        // *.test names): point the fixture's own absolute URLs at that host too.
        const host = req.headers.host ?? "";
        if (host.startsWith("127.0.0.1:")) body = body.replaceAll(`site.test:${port}`, host);
      }
      res.writeHead(route.status ?? 200, { ...siteHeaders, "content-type": type, ...route.headers });
      res.end(body);
    } finally {
      inFlight--;
    }
  });
  await new Promise<void>((r) => server.listen(listenPort, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;

  return {
    port,
    origin: (host = "site.test") => `http://${host}:${port}`,
    requests,
    maxInFlight: () => max,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

/** Fake DNS for tests: any *.test hostname resolves to the local fixture server. */
export const testResolver = async (host: string) => {
  if (host.endsWith(".test")) return [{ address: "127.0.0.1", family: 4 }];
  throw Object.assign(new Error(`ENOTFOUND ${host}`), { code: "ENOTFOUND" });
};

export const TEST_FETCH_OPTIONS = { allowLoopback: true, allowAnyPort: true, resolver: testResolver } as const;
