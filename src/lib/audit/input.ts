import { randomBytes } from "node:crypto";

/** "example.com" → "https://example.com". Anything with a scheme is left alone (and validated later). */
export function withScheme(input: string): string {
  return /^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`;
}

/** 72 random bits as 12 URL-safe characters: unguessable, not enumerable. */
export function newReportId(): string {
  return randomBytes(9).toString("base64url");
}
