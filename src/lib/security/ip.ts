import ipaddr from "ipaddr.js";

/**
 * Is this IP address safe for our server to connect to?
 *
 * Only "unicast" (ordinary public internet) addresses are allowed. Everything else
 * is blocked: loopback (127.0.0.1, ::1), private networks (10/8, 172.16/12,
 * 192.168/16, fc00::/7), link-local (169.254/16, which includes the cloud metadata
 * service at 169.254.169.254), carrier-grade NAT, multicast, reserved ranges, and
 * IPv6 forms that can wrap an IPv4 address (6to4, Teredo, NAT64).
 *
 * `ipaddr.process` unwraps IPv4-mapped IPv6 (::ffff:127.0.0.1 → 127.0.0.1) first,
 * so that disguise can't slip through.
 */
export function classifyIp(address: string): { ok: boolean; range: string } {
  if (!ipaddr.isValid(address)) return { ok: false, range: "invalid" };
  const parsed = ipaddr.process(address);
  const range = parsed.range();
  return { ok: range === "unicast", range };
}

/** Loopback only (127.0.0.0/8, ::1). Used by the test-only `allowLoopback` option. */
export function isLoopback(address: string): boolean {
  return ipaddr.isValid(address) && ipaddr.process(address).range() === "loopback";
}

export function isIpLiteral(host: string): boolean {
  return ipaddr.isValid(stripBrackets(host));
}

/** URL hostnames wrap IPv6 in brackets: "[::1]" → "::1". */
export function stripBrackets(host: string): string {
  return host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
}
