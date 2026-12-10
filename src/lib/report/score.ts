import type { Issue, Severity } from "@/lib/checks/types";

/** Penalty per check id: first occurrence, each extra occurrence, cap. */
export const PENALTY: Record<Severity, { first: number; extra: number; cap: number }> = {
  critical: { first: 15, extra: 2, cap: 25 },
  warning: { first: 5, extra: 1, cap: 10 },
  info: { first: 1, extra: 1, cap: 3 },
};

/** 100 minus a capped penalty per issue type (not per occurrence), floored at 0. */
export function score(issues: Issue[]): number {
  const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };
  const byId = new Map<string, { severity: Severity; n: number }>();
  for (const i of issues) {
    const cur = byId.get(i.id);
    // A type's severity is its most severe occurrence (noindex can be critical or warning).
    const severity = cur && RANK[cur.severity] < RANK[i.severity] ? cur.severity : i.severity;
    byId.set(i.id, { severity, n: (cur?.n ?? 0) + 1 });
  }
  let total = 0;
  for (const { severity, n } of byId.values()) {
    const p = PENALTY[severity];
    total += Math.min(p.cap, p.first + p.extra * (n - 1));
  }
  return Math.max(0, 100 - total);
}
