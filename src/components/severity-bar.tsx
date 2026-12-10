import type { Severity } from "@/lib/checks/types";
import { SEVERITY_LABEL } from "@/lib/report/catalog";

const fill: Record<Severity, string> = { critical: "bg-critical", warning: "bg-warning", info: "bg-info" };
const text: Record<Severity, string> = { critical: "text-critical", warning: "text-warning", info: "text-info" };

/** How a report's problems split by severity: a proportional bar plus the counts as text. */
export function SeverityBar({ counts }: { counts: Record<Severity, number> }) {
  const order: Severity[] = ["critical", "warning", "info"];
  const total = order.reduce((n, s) => n + counts[s], 0);
  return (
    <div>
      {total > 0 && (
        <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {order.filter((s) => counts[s] > 0).map((s) => (
            <span key={s} className={fill[s]} style={{ flexGrow: counts[s] }} />
          ))}
        </div>
      )}
      <dl className="mt-3 flex gap-6 text-sm">
        {order.map((s) => (
          <div key={s}>
            <dt className="text-muted-foreground">{SEVERITY_LABEL[s]}</dt>
            <dd className={`font-display text-2xl font-bold tabular-nums ${text[s]}`}>{counts[s]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
