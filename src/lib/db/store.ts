import "server-only";
import { createMemoryStore } from "./memory";
import { createSupabaseStore } from "./supabase";
import type { ReportStore } from "./types";
import { describeProblems, settingProblems, supabaseSettings, type SettingProblem } from "@/lib/config";

export class StorageNotConfiguredError extends Error {
  constructor(public readonly problems: SettingProblem[]) {
    super(`Report storage is not configured: ${describeProblems(problems)}.`);
  }
}

// Kept on globalThis: Next.js can load this module separately for route handlers and
// for pages, and a plain module variable would give each its own (empty) memory store.
const holder = globalThis as unknown as { __agentAuditStore?: ReportStore | null };

/** Supabase when configured; in-memory for local dev; an error on Vercel without config. */
export function getStore(env: Record<string, string | undefined> = process.env): ReportStore {
  if (holder.__agentAuditStore) return holder.__agentAuditStore;
  const { url, key } = supabaseSettings(env);
  const problems = settingProblems(env).filter((p) => p.name !== "RATE_LIMIT_SALT");
  if (url && key && problems.length === 0) holder.__agentAuditStore = createSupabaseStore(url, key);
  else if (env.VERCEL || (url && key)) throw new StorageNotConfiguredError(problems);
  else holder.__agentAuditStore = createMemoryStore();
  return holder.__agentAuditStore;
}

/** TEST ONLY: swap the store (e.g. a fresh memory store per test). */
export function setStoreForTests(store: ReportStore | null) {
  holder.__agentAuditStore = store;
}
