/** Score bands, shared by real reports and the landing-page sample so they can't disagree. */
export function scoreBand(score: number): { label: "Good" | "Needs work" | "Poor"; className: string } {
  if (score >= 90) return { label: "Good", className: "text-success" };
  if (score >= 50) return { label: "Needs work", className: "text-warning" };
  return { label: "Poor", className: "text-critical" };
}
