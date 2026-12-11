# Spec 26: Changes since the last audit, weekly re-audits, and failing a PR when the score drops

## Plain-English goal
Item 3 of the README's "What I'd build next". After you fix things, you want to know what changed: "score 61 → 84, 6 problems fixed, 1 new". Agent Audit now compares each report with the previous audit of the same site. Arnav's own sites are re-audited automatically every week, and a public **/watch** page shows their latest results. The GitHub Action can fail a pull request when the score drops.

Arnav chose (2026-12-11): his own sites, weekly; no emails, no sign-up.

## Requirements

### Changes since the last audit
1. The store gets `latestReportFor(finalUrl, before?)`: the newest unexpired report whose start page (`final_url`) is the same, optionally created before a given time. Supabase: one PostgREST query (`final_url=eq…&created_at=lt…&order=created_at.desc&limit=1`); the memory store does the same. No schema change.
2. `diffReports(previous, current)` in `src/lib/report/diff.ts` (pure): `scoreChange`, `newIssues` and `fixedIssues`, where an issue is identified by its check id + URL. Each listed issue keeps its id, title, severity and URL. Lists are complete (spec 21).
3. The report page shows a **"Changes since the last audit"** box when an earlier report of the same site exists (within the 30-day retention): the previous score and date, the score change, then every new and every fixed problem, and a link to the previous report. No box on a site's first audit.
4. The MCP `audit_site` and `get_report` results include `changes` (`previousId`, `previousScore`, `scoreChange`, `newIssues`, `fixedIssues`) when there's an earlier report, and one summary line in the text.

### Weekly re-audits
5. `src/lib/watch/sites.ts` lists the watched sites: Arnav's live sites (AdjudoAI, Bib Finder, Scram, Smash Board, Second Skool) and Agent Audit itself.
6. `GET /api/reaudit` re-audits every watched site **that has no report from the last 6 days**, in parallel, through the same `performAudit` pipeline (so the reports appear on the report pages, MCP and /watch). It returns a JSON summary per site (audited / skipped / failed).
7. **Abuse protection without a new secret:** the 6-day rule makes repeat calls do nothing, so anyone who finds the URL can trigger at most one round a week of audits that the public tool would allow anyway. If a `CRON_SECRET` is configured, requests without `Authorization: Bearer <CRON_SECRET>` are refused with 401 (Vercel sends it on scheduled runs). It doesn't use the per-IP audit rate limit.
8. `vercel.json` adds a Vercel Schedule that calls `/api/reaudit` every Monday (`17 3 * * 1`, UTC).

### /watch page
9. `/watch` lists each watched site: latest score and date, a link to its latest report, and the change since the audit before it (score change, new and fixed counts). "Not audited yet" when there's no report. Linked from the footer and in the sitemap; title and description within our own length rules (the dogfood test checks).

### GitHub Action
10. New input `fail-on-score-drop` (default `"false"`). When `"true"` and the result has `changes` with `scoreChange < 0`, the step fails with *"Score dropped from 84 to 79 since the last audit (report …)"*. The job summary shows the change line whenever there's a previous audit.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | `diffReports` on two hand-made reports → exact score change, new and fixed lists (same id on a different URL counts as new) | The diff is exact |
| T2 | Memory store: `latestReportFor` returns the newest earlier report for the same start page, ignores other sites and expired ones | Lookups are right |
| T3 | Supabase store with a fake fetch: `latestReportFor` sends exactly the expected query string | The real query is right |
| T4 | Audit the faulty fixture site twice (second time with the faulty-fixed fixture on the same origin… simulated by saving two reports) → the second report's page data has `changes` with the expected counts; the first has none | Changes appear only when there's history |
| T5 | `/api/reaudit` with a fake store and fake audit: a site audited 2 days ago is skipped, one audited 8 days ago and one never audited are audited; a second call right after does nothing | The 6-day rule holds, so repeat calls are harmless |
| T6 | With `CRON_SECRET` set: no header → 401; correct header → runs | Optional secret works |
| T7 | Action: `fail-on-score-drop: true` and a drop → exit 1 with the message; a rise or no history → exit 0; default (false) with a drop → exit 0 | Score-drop failing works both ways |
| T8 | e2e: the report page shows the changes box after a second audit of the same fixture site; /watch renders and passes axe | The UI works |
| T9 | Break it (manual, in the PR): change 6 days to 0 → T5's second call audits again and goes red | T5 can fail |

## Out of scope
- Emails or other notifications, user accounts, letting visitors watch their own sites.
- History beyond the 30-day report retention.
- Comparing reports of different start URLs (http vs https, www vs not) as the same site.
