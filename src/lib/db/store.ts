import "server-only";
import { createMemoryStore } from "./memory";
import { createSupabaseStore } from "./supabase";
import type { ReportStore } from "./types";

export class StorageNotConfiguredError extends Error {
  constructor() {
    super("Report storage is not configured (SUPABASE_URL and SUPABASE_SECRET_KEY).");
  }
}

let cached: ReportStore | null = null;

/** Supabase when configured; in-memory for local dev; an error on Vercel without config. */
export function getStore(env: Record<string, string | undefined> = process.env): ReportStore {
  if (cached) return cached;
  if (env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) cached = createSupabaseStore(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY);
  else if (env.VERCEL) throw new StorageNotConfiguredError();
  else cached = createMemoryStore();
  return cached;
}

/** TEST ONLY: swap the store (e.g. a fresh memory store per test). */
export function setStoreForTests(store: ReportStore | null) {
  cached = store;
}
