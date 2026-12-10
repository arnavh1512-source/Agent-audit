import dns from "node:dns";
import { Agent, request } from "undici";
import { siteUrl } from "@/lib/site";
import { classifyIp, isIpLiteral, isLoopback, stripBrackets } from "./ip";

/**
 * SSRF-safe fetch. The ONLY way this app may request a user-supplied URL.
 * Each numbered rule matches specs/02-safe-fetch.md and SECURITY.md.
 */

/** Honest user agent with a link explaining the bot (the /bot page). */
export const USER_AGENT = `AgentAuditBot/0.1 (+${siteUrl()}/bot)`;

export const DEFAULTS = {
  maxRedirects: 5,
  timeoutMs: 8_000,
  maxBytes: 2_000_000,
} as const;

export type SafeFetchErrorCode = "blocked" | "timeout" | "redirect_loop" | "too_many_redirects" | "network";

export type RedirectHop = { url: string; status: number };

export class SafeFetchError extends Error {
  constructor(
    public readonly code: SafeFetchErrorCode,
    public readonly reason: string,
    public readonly redirects: RedirectHop[] = [],
  ) {
    super(`${code}: ${reason}`);
    this.name = "SafeFetchError";
  }
}

export type ResolvedAddress = { address: string; family: number };
export type Resolver = (hostname: string) => Promise<ResolvedAddress[]>;

export type SafeFetchOptions = {
  method?: "GET" | "HEAD";
  maxRedirects?: number;
  timeoutMs?: number;
  maxBytes?: number;
  /** TEST ONLY: also allow 127.0.0.0/8 and ::1. Private ranges stay blocked. */
  allowLoopback?: boolean;
  /** TEST ONLY: allow non-default ports (local fixture servers use random ports). */
  allowAnyPort?: boolean;
  /** Injected in tests to simulate DNS answers. Defaults to the system resolver. */
  resolver?: Resolver;
};

export type SafeFetchResult = {
  url: string; // final URL after redirects
  status: number;
  headers: Record<string, string>;
  /** Every Set-Cookie header (headers keeps only the first value of a repeated header). */
  setCookies?: string[];
  contentType: string;
  body: string;
  truncated: boolean;
  redirects: RedirectHop[];
};

const systemResolver: Resolver = (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true });

function isAllowedAddress(address: string, opts: SafeFetchOptions): { ok: boolean; range: string } {
  const verdict = classifyIp(address);
  if (!verdict.ok && opts.allowLoopback && isLoopback(address)) return { ok: true, range: "loopback" };
  return verdict;
}

/**
 * Rules 1–3 and 5: scheme, credentials, port, and IP literals.
 * Returns the parsed URL or throws SafeFetchError("blocked").
 * Note: the WHATWG URL parser normalises disguised IPv4 such as 2130706433,
 * 0x7f000001 and 127.1 into 127.0.0.1 before we check it.
 */
export function validateUrl(input: string, opts: SafeFetchOptions = {}): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new SafeFetchError("blocked", "Not a valid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SafeFetchError("blocked", `Only http and https are allowed (got ${url.protocol})`);
  }
  if (url.username || url.password) {
    throw new SafeFetchError("blocked", "URLs with a username or password are not allowed");
  }
  // url.port is "" when the port is the scheme's default (80/443).
  if (url.port !== "" && !opts.allowAnyPort) {
    throw new SafeFetchError("blocked", `Port ${url.port} is not allowed; only 80 and 443`);
  }
  if (!url.hostname) throw new SafeFetchError("blocked", "URL has no host");
  if (isIpLiteral(url.hostname)) {
    const ip = stripBrackets(url.hostname);
    const verdict = isAllowedAddress(ip, opts);
    if (!verdict.ok) throw new SafeFetchError("blocked", `Address ${ip} is not public (${verdict.range})`);
  }
  return url;
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | ResolvedAddress[], family?: number) => void;

/**
 * Rules 4 and 6: the DNS lookup that the socket itself uses.
 * The addresses checked here are exactly the ones the connection receives, so
 * there is no second lookup an attacker could answer differently (DNS rebinding).
 */
export function createGuardedLookup(opts: SafeFetchOptions) {
  const resolve = opts.resolver ?? systemResolver;
  return (hostname: string, options: { all?: boolean } | number | undefined, callback: LookupCallback) => {
    resolve(hostname).then(
      (addresses) => {
        if (addresses.length === 0) return callback(dnsError(hostname, "no addresses"), "");
        for (const { address } of addresses) {
          const verdict = isAllowedAddress(address, opts);
          if (!verdict.ok) {
            const err = dnsError(hostname, `resolves to non-public address ${address} (${verdict.range})`);
            (err as NodeJS.ErrnoException & { blocked?: boolean }).blocked = true;
            return callback(err, "");
          }
        }
        const wantsAll = typeof options === "object" && options?.all;
        if (wantsAll) return callback(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
      },
      (err: NodeJS.ErrnoException) => callback(err, ""),
    );
  };
}

function dnsError(hostname: string, why: string): NodeJS.ErrnoException {
  const err: NodeJS.ErrnoException = new Error(`${hostname} ${why}`);
  err.code = "ENOTFOUND";
  return err;
}

// JavaScript is readable so the site's own scripts can be scanned for leaked keys (spec 23).
const READABLE = /^(text\/html|application\/xhtml\+xml|text\/plain|text\/xml|application\/xml|application\/[\w.+-]+\+xml|text\/javascript|application\/(x-)?javascript|application\/ecmascript)\b/i;

function headerValue(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] ?? "" : v ?? "";
}

async function readCapped(
  body: AsyncIterable<Uint8Array> & { destroy?: () => void },
  maxBytes: number,
): Promise<{ text: string; truncated: boolean }> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  for await (const chunk of body) {
    const room = maxBytes - size;
    if (chunk.byteLength >= room) {
      chunks.push(chunk.subarray(0, room));
      size += room;
      truncated = chunk.byteLength > room;
      break;
    }
    chunks.push(chunk);
    size += chunk.byteLength;
  }
  if (truncated) body.destroy?.();
  return { text: new TextDecoder("utf-8").decode(Buffer.concat(chunks)), truncated };
}

/** Find out whether an error came from our own guarded lookup blocking an address. */
function findBlocked(err: unknown): string | null {
  let e: unknown = err;
  for (let i = 0; i < 5 && e; i++) {
    if (typeof e === "object" && e !== null && "blocked" in e) return String((e as { message?: unknown }).message);
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

export async function safeFetch(input: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const opts = { ...DEFAULTS, ...options };
  const agent = new Agent({ connect: { lookup: createGuardedLookup(opts) } });
  const redirects: RedirectHop[] = [];
  const seen = new Set<string>();
  let current = input;

  try {
    for (;;) {
      let url: URL;
      try {
        url = validateUrl(current, opts);
      } catch (err) {
        // Attach the hops so far, so a blocked redirect still shows how we got there.
        throw toSafeFetchError(err, redirects);
      }
      const key = url.href;
      if (seen.has(key)) throw new SafeFetchError("redirect_loop", `Redirect loop at ${key}`, redirects);
      seen.add(key);

      let res: Awaited<ReturnType<typeof request>>;
      try {
        res = await request(url, {
          dispatcher: agent,
          method: opts.method ?? "GET",
          headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
          signal: AbortSignal.timeout(opts.timeoutMs),
          headersTimeout: opts.timeoutMs,
          bodyTimeout: opts.timeoutMs,
        });
      } catch (err) {
        throw toSafeFetchError(err, redirects);
      }

      const status = res.statusCode;
      const location = headerValue(res.headers.location);
      if (status >= 300 && status < 400 && location) {
        res.body.destroy();
        redirects.push({ url: key, status });
        if (redirects.length > opts.maxRedirects) {
          throw new SafeFetchError("too_many_redirects", `More than ${opts.maxRedirects} redirects`, redirects);
        }
        current = new URL(location, url).href;
        continue;
      }

      const contentType = headerValue(res.headers["content-type"]);
      let text = "";
      let truncated = false;
      if (opts.method !== "HEAD" && READABLE.test(contentType)) {
        try {
          ({ text, truncated } = await readCapped(res.body, opts.maxBytes));
        } catch (err) {
          throw toSafeFetchError(err, redirects);
        }
      } else {
        res.body.destroy();
      }

      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.headers)) headers[k] = headerValue(v);
      const raw = res.headers["set-cookie"];
      const setCookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
      return { url: key, status, headers, setCookies, contentType, body: text, truncated, redirects };
    }
  } finally {
    await agent.close().catch(() => {});
  }
}

function toSafeFetchError(err: unknown, redirects: RedirectHop[]): SafeFetchError {
  if (err instanceof SafeFetchError) {
    return err.redirects.length || !redirects.length ? err : new SafeFetchError(err.code, err.reason, redirects);
  }
  const blocked = findBlocked(err);
  if (blocked) return new SafeFetchError("blocked", blocked, redirects);
  const name = (err as Error)?.name ?? "";
  const code = (err as NodeJS.ErrnoException)?.code ?? "";
  if (name === "TimeoutError" || name === "AbortError" || /TIMEOUT/i.test(code)) {
    return new SafeFetchError("timeout", "The site took too long to respond", redirects);
  }
  return new SafeFetchError("network", (err as Error)?.message ?? "Network error", redirects);
}

/**
 * TEST ONLY escape hatch for Playwright, which must crawl a local fixture server.
 * Never active on Vercel, whatever the flag says.
 */
export function testOptionsFromEnv(env: Record<string, string | undefined>): Pick<SafeFetchOptions, "allowLoopback" | "allowAnyPort"> {
  const on = env.AGENT_AUDIT_TEST_ALLOW_LOOPBACK === "1" && !env.VERCEL;
  return on ? { allowLoopback: true, allowAnyPort: true } : {};
}
