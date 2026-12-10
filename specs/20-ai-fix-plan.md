# Spec 20: "Plan my fixes" with AI (V1)

## Plain-English goal
A report can list 30 issues. A button on the report page, **"Plan my fixes with AI"**, turns them into a short, ordered plan in plain English: what to fix first and why, which fixes are 5-minute jobs, and which belong together. It shows Agent Audit calling an AI model safely, with untrusted website text kept as data.

## Assumptions (correct these before building)
1. **Vercel AI Gateway, through the existing Vercel project.** On Vercel, authentication is automatic (OIDC), so there's **no API key to manage**. Locally, `vercel env pull` provides the token.
2. **Cost:** Vercel gives **$5 of free AI Gateway credit a month** for a subset of models, **but only if the Vercel team has a payment method on file**. One plan should cost well under a cent. See Open question 1.
3. **The AI SDK** (`ai` package, v7) is added as a dependency. It's the standard way to call AI Gateway from Next.js.
4. **The model** is picked from AI Gateway's live model list at build time, preferring a fast, cheap model in the free subset (for example a small Claude model). The exact model id is recorded in the PR, not guessed.

## Requirements
1. **`POST /api/reports/[id]/plan`:**
   - Loads the saved report (404 if missing or expired).
   - Sends only Agent Audit's own wording plus sanitised issue details to the model, with the website text in a marked data block and an instruction that it's data.
   - Returns the plan as plain text (≤ 400 words).
2. **Caching:** one plan per report. The plan is saved with the report (a new nullable column via a migration), so repeat clicks and shared links cost nothing.
3. **Limits:**
   - A separate rate limit: 10 plans per hour per IP, using the same hashed-IP mechanism.
   - A 30-second timeout and a `maxOutputTokens` cap.
   - The button is disabled while running.
4. **Rendering:** the plan is shown as plain text (no HTML, no `dangerouslySetInnerHTML`, no clickable links from model output), with an "AI-generated, check before acting" note.
5. **Off switch:** if the gateway isn't configured (no OIDC token or key), the button doesn't appear, and the API returns 503 naming the missing setting.
6. **MCP (small):** the `get_report` output includes the plan if one already exists. No new tool in V1.

## Test cases
| # | Test | Proves |
|---|---|---|
| T1 | Route with a fake model (AI SDK mock provider) → 200, plain text, the plan saved; a second call returns the saved plan without calling the model | Caching works and saves money |
| T2 | The prompt sent to the model contains the website's hostile title only inside the data block, after the warning | Prompt-injection hygiene |
| T3 | Model output containing `<script>` and a markdown link → rendered as literal text in the browser (e2e), no link element | Model output can't inject HTML |
| T4 | 11th request in an hour from one IP → 429 | Cost can't be run up by one person |
| T5 | Unknown or expired report id → 404 without calling the model | Validation before spending |
| T6 | No gateway configured → no button, API 503 naming the setting | Safe when switched off |
| T7 | axe WCAG AA on a report page with a plan, in both themes | Accessible |

## Out of scope (V2)
- Applying fixes automatically, or AI fixes per issue.
- Streaming the plan as it's written.
- A `plan_fixes` MCP tool.

## Open questions
1. **Payment method:** AI Gateway's free $5 a month needs a card on your Vercel team. Are you OK adding one? If not, we skip this feature for now.
2. **Database change:** saving plans needs one new column on the reports table (a migration you'd run in Supabase, like before). OK?
