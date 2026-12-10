import "server-only";
import { createMemoryStore } from "./memory";
import { createSupabaseStore } from "./supabase";
import type { ReportStore } from "./types";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("Report storage is not configured (SUPABASE_URL and SUPABASE_SECRET_KEY).");
  }
}

// Kept on globalThis: Next.js can load this module separately for route handlers and
// for pages, and a plain module variable would give each its own (empty) memory store.
const holder = globalThis as unknown as { __agentAuditStore?: ReportStore | null };

/** Supabase when configured; in-memory for local dev; an error on Vercel without config. */
export function getStore(env: Record<string, string | undefined> = process.env): ReportStore {
  if (holder.__agentAuditStore) return holder.__agentAuditStore;
  if (env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) holder.__agentAuditStore = createSupabaseStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY);
  else if (env.VERCEL) throw new StorageNotConfiguredError();
  else holder.__agentAuditStore = createMemoryStore();
  return holder.__agentAuditStore;
}

/** TEST ONLY: swap the store (e.g. a fresh memory store per test). */
export function setStoreForTests(store: ReportStore | null) {
  holder.__agentAuditStore = store;
}
