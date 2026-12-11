// Agent Audit GitHub Action (spec 18). Plain Node (no dependencies): GitHub's runners
// already have Node. Calls the Agent Audit MCP endpoint's audit_site tool over JSON-RPC.

const THRESHOLDS = ["critical", "warning", "never"];
const TIMEOUT_MS = 150_000; // an audit takes up to 120 s on the server

/** Text from the audited site can't add HTML or break the Markdown table in the job summary. */
export function escapeMarkdown(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/[\r\n]+/g, " ")
    .replace(/([\\`*_[\]|])/g, "\\$1");
}

function summaryMarkdown(url, r, failOn) {
  const lines = [
    `## Agent Audit: ${r.score}/100 (${escapeMarkdown(r.band)})`,
    "",
    `${escapeMarkdown(url)}: ${r.pagesAudited} page${r.pagesAudited === 1 ? "" : "s"} audited. ${r.counts.critical} critical, ${r.counts.warning} warnings, ${r.counts.info} info.`,
  ];
  if (r.changes) {
    const c = r.changes;
    const delta = c.scoreChange === 0 ? "unchanged" : `${c.scoreChange > 0 ? "+" : ""}${c.scoreChange}`;
    lines.push("", `Since the last audit (${escapeMarkdown(c.previousDate.slice(0, 10))}, ${c.previousScore}/100): score ${delta}, ${c.fixedIssues.length} fixed, ${c.newIssues.length} new.`);
  }
  if (r.coverage && !r.coverage.complete) lines.push("", "⚠️ The audit couldn't see the whole site (page, time or link limits). The score covers the audited pages only.");
  if (r.issues.length) {
    lines.push("", "| Severity | Problem | Occurrences |", "|---|---|---|");
    for (const i of r.issues) lines.push(`| ${escapeMarkdown(i.severity)} | ${escapeMarkdown(i.title)} | ${i.affected.length} |`);
  } else {
    lines.push("", "No problems found.");
  }
  lines.push("", `[Full report with fix prompts](${encodeURI(r.reportUrl)}) · build fails on: ${failOn}`);
  return lines.join("\n");
}

/**
 * Runs one audit. Returns the exit code (0 pass, 1 fail). All I/O is injected so the
 * action can be tested against the real MCP route without a network.
 */
export async function runAction({ inputs, fetch: fetchImpl, setOutput, writeSummary, log }) {
  const url = (inputs.url ?? "").trim();
  const failOn = (inputs["fail-on"] || "critical").trim();
  const server = (inputs.server || "https://ai-crawler-seven.vercel.app").trim().replace(/\/+$/, "");
  const failOnError = (inputs["fail-on-error"] || "false").trim() === "true";
  const failOnDrop = (inputs["fail-on-score-drop"] || "false").trim() === "true";

  if (!url) return log("::error::Input 'url' is required."), 1;
  if (!THRESHOLDS.includes(failOn)) return log(`::error::Input 'fail-on' must be one of: ${THRESHOLDS.join(", ")}.`), 1;

  const problem = (message) => {
    log(`${failOnError ? "::error::" : "::warning::"}Agent Audit couldn't run: ${message}`);
    return failOnError ? 1 : 0;
  };

  let body;
  try {
    const res = await fetchImpl(`${server}/api/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "audit_site", arguments: { url } } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return problem(`the server answered HTTP ${res.status}.`);
    body = await res.json();
  } catch (err) {
    return problem(err instanceof Error ? err.message : String(err));
  }

  if (body.error) return problem(String(body.error.message ?? "unknown error"));
  const result = body.result ?? {};
  if (result.isError || !result.structuredContent) return problem(result.content?.map((c) => c.text).join(" ") || "no report returned.");

  const r = result.structuredContent;
  setOutput("score", String(r.score));
  setOutput("report-url", r.reportUrl);
  setOutput("critical", String(r.counts.critical));
  setOutput("warnings", String(r.counts.warning));
  setOutput("score-change", r.changes ? String(r.changes.scoreChange) : "");
  writeSummary(summaryMarkdown(url, r, failOn));
  log(`Agent Audit: ${r.score}/100, ${r.counts.critical} critical, ${r.counts.warning} warnings. ${r.reportUrl}`);

  const failing = failOn === "critical" ? r.counts.critical : failOn === "warning" ? r.counts.critical + r.counts.warning : 0;
  let code = 0;
  if (failing > 0) {
    log(`::error::Agent Audit found ${failing} issue${failing === 1 ? "" : "s"} at or above "${failOn}". See ${r.reportUrl}`);
    code = 1;
  }
  if (failOnDrop && r.changes && r.changes.scoreChange < 0) {
    log(`::error::Score dropped from ${r.changes.previousScore} to ${r.score} since the last audit (${r.changes.previousDate.slice(0, 10)}). See ${r.reportUrl}`);
    code = 1;
  }
  return code;
}

// Entry point when run by GitHub Actions (not when imported by tests).
const { pathToFileURL } = await import("node:url");
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { appendFileSync } = await import("node:fs");
  const input = (name) => process.env[`INPUT_${name.replace(/ /g, "_").toUpperCase()}`] ?? "";
  const code = await runAction({
    inputs: { url: input("url"), "fail-on": input("fail-on"), server: input("server"), "fail-on-error": input("fail-on-error"), "fail-on-score-drop": input("fail-on-score-drop") },
    fetch: globalThis.fetch,
    setOutput: (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${String(v).replace(/[\r\n]/g, " ")}\n`),
    writeSummary: (md) => process.env.GITHUB_STEP_SUMMARY && appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`),
    log: (line) => console.log(line),
  });
  process.exitCode = code;
}
