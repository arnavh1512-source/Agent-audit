import { createHash } from "node:crypto";

export const AUDITS_PER_WINDOW = 5;
export const WINDOW_SECONDS = 60 * 60;

/**
 * The client IP. On Vercel, x-real-ip and x-forwarded-for are set by the platform
 * and client-supplied values are overwritten. On other hosts these headers can be
 * spoofed unless a trusted proxy sets them (documented in SECURITY.md).
 */
export function clientIp(headers: Headers): string {
  return headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Salted SHA-256 so raw IP addresses are never stored. */
export function rateLimitKey(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export class SaltNotConfiguredError extends Error {
  constructor() {
    super("RATE_LIMIT_SALT is not configured.");
  }
}

export function rateLimitSalt(env: Record<string, string | undefined> = process.env): string {
  if (env.RATE_LIMIT_SALT) return env.RATE_LIMIT_SALT;
  if (env.VERCEL) throw new SaltNotConfiguredError();
  return "local-development-salt";
}
