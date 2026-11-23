# Job Search Copilot

A full-stack job application management platform with MCP-powered AI integrations, persistent workflow orchestration, and evidence-based job description matching.

Built with React, TypeScript, Node.js, and MongoDB, Job Search Copilot integrates Gmail application tracking, job-fit analysis, and a custom Model Context Protocol (MCP) server that enables AI assistants to interact with structured application data and backend workflows.

The system coordinates long-running JD recovery through persistent queues, atomic leasing, retry policies, and duplicate prevention. Ambiguous matches remain subject to human review, while evaluation history and source evidence are preserved for auditing.

Designed as a practical application for exploring reliable AI-assisted workflows, backend integration, and human-in-the-loop automation.

## Architecture

![Architecture: React dashboard and Chrome extension over a Node.js TypeScript API, with MongoDB, Gmail, and MCP](docs/screenshots/architecture.svg)

Illustrative architecture based on this README, not a complete internal service diagram. The MCP server is a local stdio process that calls the same API services as the dashboard — it is not a second backend.

## Screenshots

Sample UI from a fictional search (placeholder candidate and companies). No live inbox data.

### Daily next steps and interviews

![Dashboard with next steps, upcoming interviews, and application counts](docs/screenshots/dashboard-next-steps.jpg)

The dashboard opens on what needs you today: ranked next steps with optional drafts (reply, prep, follow-up, thank-you), a waiting-on-you list with due dates, confirmed interview times, and application counts for the window. Interview counts one application that reached a screen, not extra rounds. Drafts are created in Gmail only after you approve; nothing is sent.

### Application tracking and JD review

![Application table with company, status, fit score, and JD match](docs/screenshots/application-tracking.jpg)

Gmail applications are grouped by company and role. Each row shows current status and furthest stage, a blind fit score, how the job description was matched, and whether the row is on the tracker. Ambiguous postings stay in "Needs your pick" until you confirm on the dashboard or on **JD Review** (`/jd-review`). Missing postings are marked not found instead of being guessed.

### Application insights

![Application insights coverage table and seniority screening rates](docs/screenshots/application-insights.png)

Insights summarize the decided search so far: how many applications have a fit score, how callbacks break down, and descriptive rates by seniority and degree language on the posting. Recent applications that are still too early to judge are left out. The numbers are a sketch of this search, not a hiring rule.

### Fit, patterns, and scoring adjustments

![Fit-score callback bars, role-type pattern, and a proposed scoring adjustment](docs/screenshots/insights-fit-and-adjustments.jpg)

The same panel checks whether higher fit scores lined up with more callbacks, flags patterns such as specialized AI / FDE roles, and can propose a small scoring adjustment for future roles. Approved adjustments never rewrite existing scores.

## Engineering Highlights

- **MCP without a second backend.** Cursor and Claude Desktop talk to the existing Gmail, evaluation, recovery, and insights services over stdio. Compact tools return allowlisted fields only. Assistants can propose changes; score revisions require dashboard approval; no email sending.
- **Persistent recovery orchestration.** Missing-JD search uses a Mongo-backed queue with atomic leases, retry schedules, and duplicate-URL prevention. Overlapping sessions cannot claim the same application. Progress survives chat history.
- **Evidence before scoring.** Submitted postings store an immutable evidence snapshot and a shadow recommendation. Shadow mode never confirms or scores. You confirm in JD Review; historical scores stay frozen.
- **Identity and non-job handling.** Claim keys are grouped over a 120-day identity window, then filtered for eligibility, so submit cannot silently merge orphan keys. Talent-pool or event registrations are an explicit `not_a_job_posting` class, distinct from `not_found`. Removed or rejected candidate URLs are not reactivated on duplicate submit; location disagreements can be held for geographic review.
- **Conservative, auditable scoring.** Fit is capability ± survivability − gap dock, with hard gates. A scored row is never rewritten by later syncs, recovery, or MCP. Diagnostics and human corrections are stored separately.
- **Insights that refuse small-sample overclaim.** Callback comparisons use Fisher's exact test with FDR correction, Wilson intervals, and a 15-per-side bar before anything is called conclusive. Headlines stay calibrated; approved adjustments apply only to roles scored from then on.

MCP tools, recovery contracts, and the human-in-the-loop rules are in [MCP for Cursor and Claude Desktop](#optional-mcp-for-cursor-and-claude-desktop).

## A. Project Overview

The app ingests job posts (pasted text, URL, or a one-click capture from the Chrome extension), extracts structured data, scores fit conservatively, recommends whether to apply, suggests a resume, and supports on-demand generation of application materials.

A Gmail dashboard reads application emails, groups them into applications with their current status, recovers the original job description, and scores it blind to the outcome so you can see whether the fit score predicts real results.

A low-cost agentic layer sits on top: a daily agent that finds next steps (follow-ups, thank-yous, interview prep) and an on-demand chat assistant. Email drafts and most tracker changes wait for approval. Silent applications auto-lapse in the tracker (and un-lapse if a later email shows progress); the app never sends email (see "Agentic layer" below).

It is designed as an operator assistant, not an autonomous applier.

## B. Features

**Triage and prep**

- Structured job extraction from pasted text/URL inputs
- Conservative fit scoring: capability ± survivability adjustment − gap dock, with explicit hard gates and rule penalties
- Recommendation is the score tier, nothing else: Strong apply (80+), Apply (65–79), Apply but weak (stretch) (50–64), Weak (under 50, including hard-gated roles, which are capped at 25 and show the gate reason)
- Resume recommendation between your two resume variants: `BASE` (general) and `AI` (specialized). See section H. Older records may show legacy `SWE`/`SIE`/`EARLY_CAREER`
- On-demand generation of cover letter, why-company, talking points, and bullet candidates
- Tracker workflow with an explicit "confirm applied" flow, editable applied date, and notes. The tracker is ordered by applied date, newest first; a lapsed or rejected role keeps its applied date, and rows never applied to sort last. Last-updated times live on the dashboard (and in the date tooltip)
- Tracker import from a spreadsheet (`xlsx`)
- Top Jobs: daily scan of LinkedIn, Indeed, ZipRecruiter, and Remote Hunter job-alert emails (needs Gmail connected). Only remote or NYC roles that are still open are kept; roles are de-duplicated against the tracker and past applications, scored, and filtered by score. A cheap batched pre-screen ranks queued alert titles first, so the few paid scorings (5 per run, $2/month cap) go to the most promising roles. Listed roles are rechecked and hidden once the posting closes. "I applied" confirms you applied today, moves the row onto the tracker, and hides it from Top Jobs
- Local resume context grounding from files on your machine

**Chrome extension (capture)**

- Side panel that captures the JD from the current page and scores it with your local API
- Capture methods, best first: your text selection, JSON-LD `JobPosting` data, known JD containers on common boards, or paste
- Duplicate captures of the same URL are reused. "Re-score" forces a fresh score
- Recent captures list with a link to the full assessment in the web app

**Gmail dashboard (`/`)**

- Google OAuth with exactly two scopes: `gmail.readonly` and `gmail.drafts.create` (create drafts only, never send). Full email bodies are never stored, only a per-message classification
- Free rule-based prefilter, then an LLM classifier: applied, assessment, interview, rejected, offer, other. Calendar invites from company domains count as interviews
- Groups emails into applications by company and role, tracks status and the furthest stage reached (e.g. "rejected after interviewing"), and flags estimated applied dates when no confirmation email exists. Two openings at one company stay separate when their titles name different specialties ("Content Data Products" vs "AI Platforms and Products"), and a bare "Software Engineer" email only joins an opening when exactly one matches. Meeting or stage names ("Initial Screen Call", "Phone Interview") are not treated as job titles- Interview rounds: each interview email gets a small extra LLM read for the round number, what the round is and who it's with. Emails about the same round (invite, calendar invite, reschedule) are grouped together, and the status shows "Recruiter screen", "2nd round", "3rd round · technical with Jane Doe", or "rejected after 2nd round". Each sync also backfills round details for older interview emails, whatever their age
- Interview vs interviewing: the "Interview" status card counts applications that reached an interview in the window. Being actively in process is shown separately: an "Interviewing" pill (an open application with an upcoming interview or interview email in the last 21 days, otherwise "Interviewed") and an "Interviewing now" list in the upcoming interviews card
- Upcoming interviews: the top of the dashboard lists confirmed interview times from the last 60 days of email, soonest first, with company, role, round, date and time (with a "Today" / "Tomorrow" / "In N days" badge). Reschedules replace the earlier time; cancelled interviews and rejected roles drop off. Times stated without a timezone use `USER_TIMEZONE` (defaults to your machine's zone)
- Scoring details: click any fit score to open the full breakdown: category scores, survivability, hard gates and the rules that fired, penalties, extractor output and the stored JD. Scores given before this snapshot existed can be audited with "Run diagnostic re-score", which re-runs the stored JD and saves the result separately. The original score never changes
- Matches applications to tracker rows and suggests status updates (e.g. "Update to Rejected"). A row matches on company (exact, or the shorter name leading the longer word for word, so "Pave" = "Pave Finance"), a similar role, and applied dates within 21 days
- Scored applications with no tracker row are added to the tracker automatically, once, from the stored score (never re-scored), with their Gmail status history
- Interview prep: "Prep" on an upcoming interview opens a short brief (company bio, the round, likely questions with what to say, your strongest matches and weak spots, questions to ask). It's generated once per application, stored, and never feeds the score. Answers are kept to complete sentences. The brief can be read as sections, a minimal page, tabs, rehearsal flip cards, or an atmospheric layout
- 7- or 30-day window. Syncing again only processes new mail

**JD recovery and blind scoring**

For each application, the app tries to find the original posting, verifies it is the same job, and only then scores it. The scorer sees only the JD text and a company hint, never the emails or the outcome. Steps, cheapest first, stopping at the first verified match:

1. A saved prospect (MCP): a unique, specific company and role can auto-attach without a URL or requisition ID when seniority and other known identity fields agree and no competing prospect exists. Generic titles, role-less Gmail applications, seniority conflicts, and multiple candidates go to review. `confirmCandidate` accepts a `prospectId` and does not invent URLs
2. The email itself: an inline JD, or posting links (Greenhouse, Lever, Ashby, Workday, LinkedIn guest pages, JSON-LD)
3. Company job boards named in the emails (sender domains, Workday tenant links, Greenhouse embeds)
4. Guessed board slugs on the free public APIs: Greenhouse, Lever, Ashby, SmartRecruiters, Workable (cached per company)
5. Serper web search, only when no company board was found, within a lifetime query budget

Verification rules:

- Requisition ID match, or exactly one open job on the company's own board with a near-identical title (strict title similarity, level markers like I/II kept)
- Ties are broken by the title or city named in the email. Identical postings repeated per location are merged
- Anything weaker is kept as a candidate for you to pick, or you can paste the JD yourself
- Applications that stay unscored can be recovered through Claude Desktop: Claude retrieves the live posting and submits it as a review candidate. Confirm still happens in the dashboard or JD Review; submit never scores

Scores are final: a scored row is never re-scored by later syncs, recovery runs, or a change in the application's key. Each new score stores its full scoring detail (click the score to see it). A deliberate one-off rescore of every stored JD is only done by hand after a scoring bug fix, never automatically.

Current recovery behavior:

- Search progress lives in a Mongo queue with atomic leases, retry dates, and duplicate-URL prevention. Overlapping sessions cannot claim the same application. A submitted candidate is not complete until you confirm a full posting and a score is stored
- Duplicate submits of the same normalized URL return `already_submitted`. Removed or rejected candidate URLs stay removed; they are not reactivated by submitting the same URL again
- Location disagreements that identify a different requisition are held out of default **JD Review** until you restore the candidate (a geographic override). That restore does not score
- Claim grouping uses a 120-day identity window, then eligibility. Submit cannot silently merge orphan keys. If Gmail no longer has the key, the queue row stays `unresolved_application` and still counts in progress
- Talent-pool or event registrations are an explicit `not_a_job_posting` / `talent_pool_or_event` class, distinct from `not_found`. They stay on the Gmail record, are excluded from recovery, and refuse scoring until restored

**MCP (Cursor and Claude Desktop)**

A local stdio server talks to the same Gmail, evaluation, recovery, and insights services as the dashboard — not a second backend. Compact tools return allowlisted fields only.

- Save a pasted JD as a prospect. Unique, specific company/role matches can attach later; generic titles and conflicts go to review. Saving does not create an application or score by itself
- Recover missing JDs: list unscored applications, claim a leased batch, submit a retrieved posting as a **review candidate**, or record `not_found` / retry / skip / `not_a_job_posting` / `unresolved_application`. Submit never scores
- Classify an application as `job_posting`, `talent_pool_or_event`, or `unknown` (explicit reason required; never inferred from completeness)
- Read-only scoring audit: sample stored scores, open a scoring packet, propose a correction as an opinion. The proposal does not write a new score
- Assistants cannot confirm a JD, rescore, send email, mutate the tracker, or query Gmail live. Confirm and scoring stay in the dashboard / JD Review. Details: [MCP for Cursor and Claude Desktop](#optional-mcp-for-cursor-and-claude-desktop)

**Agentic layer (approval-based)**

Two features act on your behalf, both built so that the model only reads and suggests. Email drafts and most tracker changes go through a card you approve. One exception: after 30 days of silence on an open application, the tracker is marked `lapsed` automatically; a later process email (interview, assessment, offer, rejection) moves it forward again.

*Next steps agent (dashboard card)*

- Once a day, after the first Gmail sync past 7am (or "Refresh" on the card), free rules scan your applications for:
  - a pending request to reply to (schedule, assessment, offer)
  - an interview in the next 3 days (prep)
  - an interview in the last 2 days (thank-you)
  - no reply for 7–29 days mid-process (follow-up)
- Open tracker rows with no email for 30+ days are marked `lapsed` automatically (no Next steps card). A later Gmail update moves the row from `lapsed` to the new status (interviewing, assessment, offer, rejected)
- One gpt-5-mini call then ranks the new items, explains each in a sentence, and writes short email drafts. Items written on an earlier day are rewritten in that same daily call, so priorities and wording stay current; items written today, dismissed, or done are not paid for again. Due times show the date with a live countdown ("Oct 6, 10:45 AM (in 23h)"), so the text never carries a stale "in N hours". About $0.001–0.02 per day
- What it does on its own: write suggestions and draft text inside the app, and auto-lapse / un-lapse tracker rows from Gmail silence or later process email. What waits for you: "Approve" on remaining tracker-change cards; "Create Gmail draft" opens an editor (recipient + text) and saves a reply draft in the original thread

*Chat assistant (every page)*

- "Ask assistant" (bottom right) answers plain-language questions ("What should I do today?", "Which applications went quiet?", "Draft a follow-up for my last interview") from your applications, tracker, Top Jobs queue, Next steps, stored JDs, and costs
- It works through read-only lookup tools, at most 6 model steps per message with only the last 6 turns of history sent. About $0.002–0.01 per message
- It can propose three actions, each shown as a card: change a tracker status, draft a reply email (editable before it's saved as a Gmail draft), or score a queued Top Jobs listing. Approve runs exactly the stored card, once; the model can't trigger it itself

*Safety and cost model*

- Gmail permissions are read + create drafts. The app has no send permission and no send code; every email is sent by you from Gmail. Recipients are checked (one address, no no-reply/ATS senders) and replies are threaded to the original message
- Every paid feature has a hard monthly cap, spread evenly over the days left in the month: Top Jobs $2, Next steps agent $1.50, chat assistant $1.50, insights summary $0.30. When a day's share is used up, the feature falls back to free rules or says so without calling the model
- The cost card shows this month's spend per feature against its cap

**Application insights (dashboard card)**

- Compares the applications that led to a call or interview (a recruiter screen or later, or an offer) with the ones that didn't, across your whole tracker and Gmail history. A Gmail application linked to a tracker row counts once. Assessments alone, rejections, lapsed roles and 30+ days of silence count as no; applications under 30 days old are left out as too early
- Shows whether the fit score predicts callbacks (callback rate per score tier with plausible ranges, and an AUC check against chance, shown with the callback count and a Wilson interval). Headlines stay calibrated: a named test can be called conclusive; the card does not lead with a single "Conclusive" pill. With a small number of callbacks the wording is that the pattern is promising, not a firm apply rule
- Coverage: how many decided applications have a fit score, how many don't and why (posting not found, fetch failed, unverified match, scoring failed, tracker row never scored, no JD), callbacks among scored vs outside that group, and whether the applied date is confirmed (tracker date or Gmail applied email) or inferred
- Seniority and screening: campus / new-grad vs junior vs mid vs senior from stored title, years, and existing rules (not a new classifier). Crossed with degree (required vs equivalent vs none). Specialized AI / FDE is a cross-cut, not a seniority band. Cells are descriptive when counts are small
- Also shows what the roles that heard back have in common (resume, location and work model, seniority, years asked, employer scale, applicant pool, domain, language gaps, degree, salary, where the posting lives, posting age, day applied), and the good fits (65+) that went quiet. Employer scale splits Mid-size from Unknown. Each pattern row shows how many applications could not be classified for that feature
- Every comparison is tested for chance (Fisher's exact test with a false-discovery correction across all patterns). A pattern is only called conclusive with at least 15 applications on each side, enough responses, and a gap of 10+ points. When nothing clears that bar the card says the differences look like randomness
- Conclusive patterns that are knowable before you apply become proposal cards. Nothing changes until you approve one; approved adjustments apply only to roles scored from then on (±4 each, ±8 total, never on hard-gated roles), show up as "Your history" in the scoring details, and stay frozen with that role. Existing scores never change, and you can turn an adjustment off at any time
- Runs weekly after a Gmail sync, or on demand with Re-run. The statistics are free; an optional plain-English summary uses a $0.30/month cap (`INSIGHTS_MONTHLY_BUDGET_USD`), well under a cent per run
- The older fit-score-by-outcome detail is folded into the card
- From Gmail, an application counts as reaching a person when a call or interview was booked (a calendar invite or a confirmed time), or when an employer's person (not an automated sender) emailed about an interview. A staffing agency's own screening call doesn't count; it only counts once the agency books an interview with the employer (hiring manager, technical, team, onsite or final round) or an offer. Leftover invites that can't be tied to a role don't count as an extra application when that company already has one
- The tracker's "Heard back?" button in the status column cycles through Heard back ✓ (a call or interview happened, e.g. a phone screen with no email trail), No call ✕ (none happened, whatever Gmail shows) and unmarked. For mail from before Gmail was connected, run the Gmail backfill (see section K)

**Dashboard metrics**
- Where the JDs came from: verified and candidate counts per source (email, company boards, Serper, pasted), with Serper usefulness and budget
- OpenAI cost: today, last 7 days, this month (with per-feature caps), per scored role, per email, and by feature, estimated from OpenAI-reported token counts
- A low-budget warning when 20% or less of the Serper budget is left

**Look and feel**

- Three themes from the picker in the top bar: Paper (default: warm cream paper, ink text, terracotta accent, serif headings), Dark (indigo), and Classic dark (the original). The choice is remembered per browser
- Score pills always keep their tier colors (green 80+, blue 65+, amber 50+, red below) in every theme

**Recent fixes**

Data integrity:

- Tests can no longer touch your real database: under vitest, `getDb()` refuses to connect unless a test harness injected an isolated DB. A JD recovery test had been writing fixture jobs into the tracker through the auto-add step; those rows were removed
- Score snapshots saved under the old recommendation labels ("Yes", "If quick", "Skip") are shown with the current tier label on read; the stored scores are unchanged

Scoring:

- A posting that states a field-specific bachelor's as required and a separate "or equivalent" line is scored as conflicting (a middle dock), not as a full equivalent-experience pass
- A platform/SRE-style title alone no longer puts a role in the infrastructure lane; it needs at least one infrastructure or enablement signal. Product-builder JDs (React/frontend, user experience, LLM features) stay in a product lane. Listings that explicitly ask for personal projects or open source floor employer-recognizability and credential signal when the candidate has a portfolio
- Go detection no longer fires on English "go" ("evaluations that go beyond benchmarks"). "Golang" always counts; a bare "Go" only counts in a language context: listed with other languages or frameworks, under a `Languages:`/`Stack:` label, alone on a line, or framed as "experience with Go", "Go services", "Strong Go required". One shared detector is used everywhere, including the deterministic extractor that previously copied every match into required skills
- The seniority hard gate (caps the score at 25) only fires when the posting obviously wants more experience: 5+ minimum years (from the years field or Required text; ranges count by their lower bound), senior-depth asks (capacity planning, performance tuning, memory management…), or people-leadership asks (direct reports, managing a team, years leading). A Senior/Staff/Principal title or Seniority label without those asks is an ambitious stretch, not a gate. An inferred "senior" label with nothing in the posting to back it is flagged for manual review. The heuristic extractor reads seniority from the title only, so body text like "senior client engineers" or "technical staff at our clients" no longer marks a role senior
- Experience gap: below the gate, the JD's years range is weighed against `screeningYears` in your profile. The dock is 2 points per year under the minimum plus 1 per year the range extends above it (at 2 years: "2–6 years" −4, "2–5 years" −3, "3–5 years" −4, "2+ years" 0; max −8). A mid-level label with no stated years is −3 unless the title says junior/entry/associate/I. The title stretch counts as −8, and the two together are capped at −12
- These seniority/experience docks are applied as a ceiling on level fit (18/20 minus the dock in level-fit points), not as a separate subtraction. The AI's level fit already judges experience, so a role it already marked down isn't docked twice, while a role it rated fully matched loses about the dock. The reason and the ceiling are shown under "Rules that fired"
- New scores store the AI's raw category scores, so a rule fix can be replayed on stored scores exactly (no AI calls, no run-to-run noise) with `replayStoredScore`
- The location hard gate no longer fires on a preferred location ("Based in San Francisco (preferred)"), regardless of how the extractor reads the work model
- All scored roles were rescored once after these fixes, then replayed deterministically with the experience-gap and level-fit-ceiling rules
- Referral language is gone. The old labels (`apply_cold`, `referral_gated`, `stretch_signal`, `skip`, `no`) came from a capability/survivability matrix that could disagree with the score, and nearly every 50–84 role read "get a referral". The recommendation is now the four score tiers above, the "referral advice" line under the score was removed, and stored roles were relabeled without changing any score

Gmail dashboard:

- Calendar invites Gmail renames for new senders ("Invitation from an unknown sender: …") are recognised as interviews; older dropped invites are re-checked automatically
- Applications split by a mangled company name are merged when they share the same company email domain
- A new booking after the previous round's interview was held starts the next round, so a follow-up meeting isn't folded into the recruiter screen
- Interview confirmation phrasing ("your interview with … is confirmed", recruiter/initial screen) is recognised as application mail. A meeting title is not stored as the job title, so it doesn't create a fake opening

## C. Repo Structure (High-Level)

- `apps/api/` - Express API, scoring/rules/orchestration, Gmail sync and JD recovery, import/verify scripts
  - `src/services/gmail/` - OAuth, sync, prefilter/classifier, application grouping
  - `src/services/gmail/jdRecovery/` - email evidence, ATS board APIs, posting fetchers, matching, Serper, metrics, saved prospects (`job_prospects`)
  - `src/services/llm/` - OpenAI Responses client (structured calls and the tool-calling loop), usage/cost tracking, per-feature monthly budgets
  - `src/services/agent/` - daily Next steps agent (rule-based candidates, one budgeted LLM pass, suggestions store)
  - `src/services/assistant/` - chat assistant (tools, proposal cards, thread storage)
  - `src/services/proposals/` - the only code paths that apply approved actions (tracker status, Gmail draft)
  - `src/services/topJobs/` - alert parsing, pre-screen, location/open checks, budgeted scoring
  - `src/services/insights/` - callback statistics, coverage and seniority tables, weekly summary
  - `src/mcp/` - MCP server (stdio): read tools, `save_job_prospect`, missing-JD recovery queue, `submit_jd_candidate`, `classify_application_posting_kind`, scoring-audit tools, compact views, Cursor / Claude Desktop launch entry
- `apps/web/` - React + Vite frontend (Dashboard, JD Review, Add Job, Top Jobs, Tracker)
- `apps/extension/` - Chrome MV3 side-panel extension (React + Vite)
- `scripts/` - root helper scripts (eval/regression utilities)
- `.env.example` - safe template for local environment config

## D. Setup Instructions

1. Install dependencies:
   - `npm install`
2. Create your local env file from the template:
   - `cp .env.example .env`
3. Fill in local values in `.env` (Mongo + OpenAI at minimum; see section E).
4. Start the API:
   - `npm run dev` (same as `npm run dev --workspace api`)
5. Start the web app in a second terminal:
   - `npm run dev:web`
6. Optional: set up the Chrome extension (section J) and the Gmail dashboard (section K).

## E. Environment Variables

The app reads environment configuration from the repository-root `.env`. See `.env.example` for every key with comments.

Required:

- `PORT`, `MONGO_URI`, `MONGO_DB_NAME`
- `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-5-mini`)

Optional, by feature:

- **Triage / resumes:** `RESUME_CONTEXT_DIR`, `PRELOAD_RESUME_CONTEXT_ON_START`, `TRIAGE_FAST_MODE`, `TRIAGE_SKIP_LLM_RESUME_SELECTION_IN_FAST_MODE`
- **Tracker seed:** `AUTO_IMPORT_TRACKER_ON_START`, `TRACKER_SEED_WORKBOOK_PATH`
- **Web:** `VITE_API_BASE_URL` (web -> API base URL)
- **Top Jobs:** `TOP_JOBS_SYNC_ENABLED`, `TOP_JOBS_*` (Gmail connection required; `SERPER_API_KEY` enables the Indeed/ZipRecruiter fallback), `TOP_JOBS_MONTHLY_BUDGET_USD` (default $2), `TOP_JOBS_MAX_TRIAGES_PER_SYNC` (default 5)
- **Next steps agent:** `AGENT_ENABLED` (default true), `AGENT_MONTHLY_BUDGET_USD` (default $1.50)
- **Chat assistant:** `ASSISTANT_MONTHLY_BUDGET_USD` (default $1.50)
- **Application insights summary:** `INSIGHTS_MONTHLY_BUDGET_USD` (default $0.30)
- **Extension:** `EXTENSION_API_TOKEN` (shared secret, also pasted into the extension options)
- **Gmail:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `WEB_APP_URL`, `GMAIL_CLASSIFY_REASONING_EFFORT` (default `minimal`)
- **JD recovery:** `SERPER_API_KEY` (optional fallback), `SERPER_MAX_QUERIES_TOTAL` (default `1250`), `JD_RECOVERY_MAX_PER_RUN` (default `5`)
- **Cost estimate:** `OPENAI_INPUT_PRICE_PER_M`, `OPENAI_CACHED_INPUT_PRICE_PER_M`, `OPENAI_OUTPUT_PRICE_PER_M` (defaults are gpt-5-mini list prices)

## F. Running API + Web + Extension

- API dev server: `npm run dev`
- Web dev server: `npm run dev:web`
- Extension build: `npm run build:extension` (or `npm run dev:extension` to rebuild on change)
- Build API + web: `npm run build`
- API tests: `npm test`
- Optional MCP server: `npm run mcp` (stdio; used by Cursor, Claude Desktop, or the MCP Inspector)

Scripts run with `tsx`. If `npx tsx` is blocked in your environment, use `node --import tsx <file>`.

### Optional: MCP for Cursor and Claude Desktop

The MCP server is **local** stdio so Cursor or Claude Desktop can talk to the existing API services — without a second copy of the product logic. It can save a pasted JD as a prospect, recover missing postings through a persistent queue, classify non-job registrations, and audit stored scores. An end-to-end live test confirmed a saved prospect can auto-attach and produce a frozen fit score, with `foundVia: "prospect"` and `matchSignals: ["prospect_auto_attached"]`. A later live test confirmed a retrieved posting can be submitted, confirmed in the dashboard, and scored, with `foundVia: "mcp"`.

**Why this shape**

- Start with a server Cursor or Claude Desktop can call, not an in-app MCP client. The web Ask assistant already has its own tools; duplicating that as an MCP client was out of scope.
- Reuse `getGmailApplications`, stored evaluations, insights, and the existing JD recovery / scoring pipeline. Do not query Gmail live from MCP, do not re-run insights, and do not invent a second database layer.
- Keep the write surface small. A Cursor or Claude Desktop chat cannot mutate the tracker directly, create drafts, or sync mail. `save_job_prospect` does not score by itself; a later company-scoped recovery run can. `submit_jd_candidate` never scores; it only queues a candidate for dashboard or JD Review. The recovery queue records search progress and leases; it never confirms or scores. Scoring-audit tools are read-only.
- Return explicit field allowlists (compact rows, not Mongo documents with secrets stripped). Compact read tools keep email bodies, sender addresses, full JDs, and credentials off the wire. `get_scoring_audit_context` is the exception that returns the stored JD and current resume/profile so an auditor can review a score.
- Trust model is the same as `npm run dev`: the MCP client launches the process as the OS user, which loads the root `.env` and `MONGO_URI` / `MONGO_DB_NAME`. There is no extra login.

**Read tools and saved prospects**

- `list_applications` — compact application rows (company, role, status, dates, optional fit total), filterable by text/status/lookback
- `get_application_details` — one application: stage, last few email subjects, interview rounds, action summary, fit totals, and recovery provenance (`foundVia`, `matchSignals`). No bodies, senders, posting URLs, candidate text, or JD text
- `get_application_insights` — the **stored** latest insights run (timestamp, headline/conclusion, coverage counts, sample sizes). Does not Re-run or call OpenAI
- `save_job_prospect` — Claude extracts company and title from the pasted JD (aggregator pastes are the usual input) and passes the original text plus optional location, seniority, requisition ID, URL, and salary. URL and requisition ID are optional and are not required for automatic matching. Raw text is stored separately from a deterministically cleaned copy (aggregator UI clutter stripped, no second LLM call). The save does not create an application. The tool returns `matchStatus` (`awaiting_gmail_application`, `queued_for_scoring`, `pending_review`, `scored`, or `unmatched`) and a `note` — report that, not a guessed “saved and evaluated.” Unique company/title matches may start a **company-scoped** background recovery run that can attach, score, and sync the tracker. `recoveryQueued: true` means that run was started or already running, not that scoring finished. `matchStatus: scored` is the only success value that means a stored fit already exists. If a recovery run is already in progress, the company-scoped request is remembered and processed when that run finishes. Gmail/API full recovery is unchanged (all pending companies in the sync window). The applications dashboard shows Gmail rows only; a standalone prospect is not an application. While an open prospect is uniquely matched to an unscored Gmail row, JD match reads “JD saved — scoring” instead of “Not checked yet.”

**Matching (tested)**

- Auto-attach only when the company and role are unique and specific, seniority and other known identity fields agree, and no competing prospect or Gmail application exists
- Generic titles, role-less Gmail applications, seniority conflicts, and multiple candidates go to review. Confirm by `prospectId` without fabricating a URL
- Duplicate detection is company- and role-aware: identical JD text at two companies stays two prospects; a generic careers URL is not enough to merge
- Both sequences work: prospect saved before Gmail confirmation, and prospect saved after Gmail already has an unscored application
- Scores stay frozen: recovery never overwrites an existing evaluation

**Recover missing JDs through Claude Desktop**

When automatic recovery cannot find a posting, ask Claude Desktop to fill the gap. Claude browses the web; the app still owns matching, completeness, and scoring.

Typical loop:

1. `list_missing_job_descriptions` — paginated allowlisted applications that are **not scored** (Gmail grouping, plus recovery status, candidate count, latest subject, submitted source URLs). No bodies, senders, JD text, or credentials
2. Claude opens the employer-linked posting (ATS or company site, not a short aggregator card) and copies the full visible original text
3. `submit_jd_candidate` — attach that posting to an **existing** application key. Requires original text, source URL, source type, match evidence, and completeness (`full` or `partial`). Stores original + cleaned text on `recovery.candidates` with `matchLevel: "low"`. Competing URLs stay side by side; duplicates of the same normalized URL return `already_submitted`
4. In the dashboard Review panel or **JD Review**, confirm the match. Scoring and tracker auto-add run only after you confirm a **full** posting. Removed or rejected URLs stay inactive if the same URL is submitted again

Completeness is decided on the server from the submitted text, not from Claude's claim:

- A full posting needs enough substantive responsibilities **and** qualifications (paragraphs or lists). About-the-company, tech-stack, and benefits blocks do not count as the job
- Claimed `partial` never upgrades to `full`. Genuinely incomplete text stays `partial` even if Claude claimed `full`
- Partial candidates are stored for review, but Confirm stays disabled until a full posting is on the row
- Claude's self-reported confidence is not an input and is never treated as proof of a match

Submit never scores, never picks a winner among competing URLs, and never overwrites a scored evaluation. A later recovery rebuild keeps MCP candidates instead of wiping them. Human confirmation is always required.

**Evidence-based JD review**

Pending candidates are reviewed on **JD Review** (`/jd-review`), an all-time queue that is not limited by the dashboard 7/30-day lookback. Each row shows employer, role, application date, source URL, completeness, match evidence, and a shadow recommendation. Confirm, reject, remove, restore, and Recheck completeness use the existing evaluation endpoints and never auto-score.

On submit the server stores an immutable evidence snapshot: source URL/type, company/title/req/location/date/completeness signals, competing postings, Claude's explanation, and optional `claudeConfidence`. Provenance is `verified_source`, `deterministic`, `claude_reported`, or `unknown`. Claude confidence is never treated as proof.

Shadow eligibility is deterministic and conservative: `eligible_for_auto_confirmation`, `manual_review`, or `reject_mismatch`. Unknown signals are not positive evidence. Hard blockers include conflicting requisition IDs or employers, incompatible title/seniority, location that identifies a different requisition, incomplete JDs, and competing postings without a requisition discriminator. Shadow mode never confirms or scores.

Removed or rejected candidates stay out of the default queue. Duplicate submit of the same URL does not reactivate them. A location mismatch that identifies a different requisition is held for geographic review until you restore it with a geo override; restore does not score.

Human decisions (confirmed, rejected, removed, selected another, corrected source/identity, pasted) are stored in `jd_review_decisions` with the pre-review snapshot and a shadow comparison. Historical scores and evaluation fingerprints are not rewritten. The shadow report is descriptive only and does not claim precision from a small sample.

**Persistent JD recovery backlog**

Claude Desktop can resume missing-JD search across sessions. Progress lives in Mongo `jd_recovery_queue`, not in chat history.

Typical loop:

1. `get_jd_recovery_progress` — mutually exclusive counts for the 120-day Gmail window: scored, unattempted, in progress, pending human JD review, not found (retry not due), skipped requires review, not a job posting, unresolved, retry due, and temporary failures
2. `claim_next_jd_recovery_batch` — atomically lease the next five eligible applications (never-attempted first, **newest applied date first**, then older unattempted, then retry_due). Applications are grouped over the 120-day identity window, then filtered for eligibility, so claimed keys match `submit_jd_candidate`. Scored rows, pending confirmation, talent-pool/event registrations, unresolved orphan keys, skipped-for-review, and recent not_found are excluded. `mode: "retry_only"` is a later pass
3. Search the public web for each claimed key, then either `submit_jd_candidate` or `record_jd_recovery_outcome`
4. `record_jd_recovery_outcome` — `candidate_submitted`, `not_found` (retry in seven days), `temporary_error`, `skipped_requires_review` (held for a human; not a posting miss; no automatic retry unless `includeSkipped`), `not_a_job_posting` (explicit talent-pool/event classification), or `unresolved_application` (Gmail no longer has the key; the queue row is kept). A submitted candidate is not complete; complete means human confirmation plus a stored score

`classify_application_posting_kind` sets `job_posting`, `talent_pool_or_event`, or `unknown` with a required reason. Talent-pool classification is never inferred from completeness, compensation, or geography. It preserves the Gmail record and any submitted evidence, excludes the key from recovery, and refuses scoring until restored.

Expired leases become eligible again. Overlapping Claude sessions cannot claim the same key. Queue rows store application keys, timestamps, short reasons, and source URLs — never Gmail bodies or credentials.

**Read-only scoring audit**

Claude can independently review stored fit scores — not replace the scorer. Use the local candidate profile and resume variants as the source of truth.

Typical loop:

1. `list_scored_applications_for_audit` — paginated scored applications with score, recommendation, resume variant, coarse role category, outcome, and whether a full scoring snapshot exists. Includes the scoring-model facts and audit protocol. No JD text
2. `get_scoring_audit_context` — one allowlisted packet: stored JD, persisted category/capability/survivability breakdown, rules and extraction when the snapshot exists, current profile, and the recommended resume. Missing historical internals are listed in `evidenceGaps` instead of being reconstructed
3. Review about 15–20 applications, compare similar roles, and report isolated errors vs repeated patterns. A proposed corrected score is an opinion with evidence, never a write

The tools do not rescore, do not call OpenAI, do not change evaluations, tracker rows, insights, or weights, and do not add write-capable MCP methods. Claude's audit is not ground truth.

**Gmail evidence (Samsara SWE II)**

- Stored `gmail_messages` have subject, from, and classifier role only — never bodies. The live confirmation/rejection emails name "Software Engineer II" in the snippet and have no job ID, team, requisition, or original application URL. MCP already returns subjects on details; nothing useful is sitting in Mongo unused. Gmail permissions and the stored-message shape are unchanged

**What MCP does not do**

- Score at the moment of capture, or run a full 120-day recovery across unrelated companies when a prospect is saved
- Auto-score a submitted JD candidate, pick among competing postings, overwrite a scored evaluation, write an audit-corrected score, confirm a JD, or send email
- Autonomous web scraping or scheduled browsing. The recovery queue is a resumable backlog, not a posting crawler
- Direct Gmail access from MCP (including raw bodies), or a second scoring engine inside MCP
- An MCP client inside the web app
- The rest of the Ask assistant catalog (`list_tracker`, `list_top_jobs`, `get_jd_excerpt`, `propose_*`, cost summary)
- A cross-process scoring claim (API and MCP still have separate in-memory run locks; `upsertIfUnscored` keeps the first stored score if both score the same key)

**Run it**

- Manual / Inspector: `npm run mcp` from the repo root (needs local Mongo and `.env`; the web UI does not have to be running)
- Cursor: register `job-search-copilot` as a stdio server. Launch with an **absolute** Node binary, the repo's `tsx` loader, and the repo as `cwd`. Cursor's GUI PATH often has no `node`, and `--import tsx` fails unless cwd is the project. `DOTENV_CONFIG_QUIET=true` keeps dotenv from writing to stdout (stdout is JSON-RPC only)
- Claude Desktop: register the same stdio launch in `~/Library/Application Support/Claude/claude_desktop_config.json`. Fully quit Claude Desktop after editing. Confirm with `list_missing_job_descriptions`, `get_jd_recovery_progress`, and `list_scored_applications_for_audit`
- Native Agent discovery in this environment works when the same launch config is in **user-level** `~/.cursor/mcp.json`. A project `.cursor/mcp.json` was discoverable but did not expose tools to Agent, so do not register the server in both places at once
- After editing Cursor MCP config: fully quit Cursor (Cmd+Q), reopen the project, check Customize → MCPs for **connected**, then use a new Agent chat. Confirm with a `list_applications` tool call, not a terminal handshake. Output → MCP Logs if it stays disconnected

## G. Mongo Setup

1. Run a local MongoDB instance (or provide a remote URI in `MONGO_URI`).
2. Set `MONGO_DB_NAME` in `.env`.
3. Start the API and verify it connects successfully in logs.

Default local URI in `.env.example`:

- `mongodb://127.0.0.1:27017/job_agent_mvp`

Gmail and recovery collections: `gmail_auth`, `gmail_messages` (classifications only), `application_evaluations` (recovered JD + blind score + outcome + posting kind + candidate review status), `job_prospects` (saved JDs: raw + cleaned text, unmatched until recovery attaches them), `jd_recovery_queue` (Claude JD-search leases and outcomes; no Gmail bodies), `jd_review_decisions` (human confirm/reject/remove with pre-review snapshots), `ats_boards` (board slug cache), `serper_usage`, `llm_usage` (per-call token counts and cost, tagged by feature).

Agentic layer collections: `agent_suggestions` and `agent_meta` (Next steps), `assistant_threads` and `assistant_proposals` (chat assistant), `gmail_outbox` (a log of every draft the app created).

## H. Make It Yours: Resumes and Profile

Scoring is only as good as what the app knows about you. There are three pieces to set up.

### 1. Your resume files (local-only, gitignored)

The app works with two resume variants:

- `BASE`: your general resume, used by default.
- `AI`: a specialized variant, used when a posting's core work matches its focus. It's named for applied-AI roles, but it can be any second track you apply to, such as data, mobile, or infrastructure.

Put them in `apps/api/data/resumes/` (or point `RESUME_CONTEXT_DIR` elsewhere) using these filenames:

- `base_resume.txt` or `base_resume.pdf`
- `ai_resume.txt` or `ai_resume.pdf`

You only need one variant to get started. The easiest way to install one is from a PDF, which copies the PDF and extracts the text the loader prefers:

```bash
cd apps/api
node --import tsx scripts/extract-resume-text.mts BASE /path/to/your-base-resume.pdf
node --import tsx scripts/extract-resume-text.mts AI /path/to/your-specialized-resume.pdf
```

If both `.txt` and `.pdf` exist for a variant, `.txt` wins. Restart the API after replacing a resume, because resume contexts are cached in memory.

### 2. Your candidate profile (local-only, gitignored)

The scorer reads your profile from `user_profile.json` in the same resume folder (`apps/api/data/resumes/user_profile.json` by default). It covers:

- headline
- strengths and weaker areas
- degree status and training
- target roles and location preferences
- flagship projects with measurable outcomes
- estimated professional years, plus optional `screeningYears`: the years to weigh against a JD's experience bar (e.g. `2` when ongoing project work makes a 2-year bar realistic). Falls back to estimated professional years
- sponsorship, citizenship and clearance status
- home location
- certifications
- hard constraints, such as "do not invent years of experience"

To create it, copy the fictional example in `apps/api/src/config/userProfile.example.ts` into JSON form, then replace every value with your own. The field types are defined in `apps/api/src/types/userProfile.ts`.

If the file is missing, the API logs a warning and scores against the example profile. Tests always use the example profile, so editing your own never changes test results.

Keep claims factual. The scorer uses them to judge requirement overlap and how well your resume would survive a screen, so inflated claims produce inflated scores. Restart the API after editing the profile.

### 3. Resume variant descriptions

`apps/api/src/config/resumeProfiles.ts` tells the selector when each variant fits. Each entry has:

- `bestFor` and `avoidFor`
- `summaryStyle`
- `emphasisKeywords`
- `exampleRationale`

Edit these to describe your own two resumes.

### Keep personal data out of git

`apps/api/data/resumes/*`, the top-level `data/` folder, and all `*.pdf`, `*.docx` and `*.xlsx` files are gitignored. Before you push, run `git status` to confirm nothing personal is staged.

## I. Tracker Import / Verify Scripts

- Import tracker spreadsheet: `npm run import:tracker --workspace api`
- Verify tracker reseed behavior: `npm run verify:tracker --workspace api`
- Re-score tracker roles: `npm run rescore:tracker` / `npm run rescore:tracker-all`
- Pull Top Jobs once: `npm run sync:top-jobs --workspace api`
- Remove old JSearch/jobsbase Top Jobs rows: `npm run purge:legacy-top-jobs --workspace api` (dry run; add `-- --yes` to delete)

Startup behavior:

- By default, API boot auto-imports `data/job_role_scores_current.xlsx` if present. Disable with `AUTO_IMPORT_TRACKER_ON_START=false` or override the path with `TRACKER_SEED_WORKBOOK_PATH`.
- Rows already imported are left alone on later imports, so status changes, notes and "Heard back" marks made in the app survive restarts. The one exception: if a row's outcome text changes in the spreadsheet, its status is updated and the change is added to its history.
- Outcome text mentioning an interview, panel, screen, onsite, hiring manager or final round imports as interviewing.
- API startup also preloads local resume context by default to reduce first-triage latency.

Triage speed notes:

- `TRIAGE_FAST_MODE=true` keeps extraction/scoring quality but skips the LLM resume-selection tie-break when deterministic selection is ambiguous.

Root-level helper scripts:

- `npm run eval:seed`
- `npm run eval:run`

## J. Chrome Extension Setup

1. Set `EXTENSION_API_TOKEN` in `.env` to any long random string and restart the API.
2. Build the extension: `npm run build:extension`.
3. In Chrome, open `chrome://extensions`, enable Developer mode, click "Load unpacked", and choose `apps/extension/dist`.
4. Open the extension options and set the API base URL (default `http://localhost:4000/api`), the same token, and the web app URL.
5. On a job posting, click the extension icon to open the side panel and capture. Select the JD text first if auto-detection picks the wrong block.

Captures are scored in the background and appear like an Add Job result: open the full assessment, then confirm applied to add it to the tracker. Capturing at apply time is the most reliable way to get a JD for every application.

## K. Gmail Dashboard + JD Recovery Setup

1. In Google Cloud Console, create an OAuth client of type "Web application" with the redirect URI `http://localhost:4000/api/gmail/oauth/callback`, and enable the Gmail API.
2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `WEB_APP_URL` in `.env`, then restart the API.
3. In the OAuth consent screen's Data access, add exactly `gmail.readonly` and `gmail.drafts.create`. Open the web app dashboard (`/`), click Connect Gmail, and approve. If you connected before drafts existed, the dashboard shows a Reconnect prompt; everything except drafting works until you do. `npm run verify:gmail-drafts --workspace api` checks the grant live (creates two test drafts to yourself, confirms sending is refused).
4. Click "Sync now" (the dashboard also syncs on load if the last sync is over 15 minutes old). While the API runs it also syncs in the background every `GMAIL_AUTO_SYNC_MINUTES` (default 15, `0` disables); a manual sync resets that timer, and only new emails and new applications cost anything. Recovery starts automatically after each sync and scores up to `JD_RECOVERY_MAX_PER_RUN` roles per run. "Recover JDs" starts a run by hand.
5. Optional: set `SERPER_API_KEY` to enable the web search fallback. Serper's 2,500 free queries are a one-time grant, so the default budget is half of that.
6. Optional: catch up on mail from before you connected Gmail with `npm run backfill:gmail --workspace api -- 2025-09-01 2026-09-04` (start and end dates). It uses the same filters and classifier as a sync, skips mail already processed, and doesn't auto-add tracker rows. Classification counts against the Gmail budget, so backfill a few months at a time.

Working the dashboard:

- **Needs your pick:** choose the right posting from the candidates, or paste the JD.
- **Not found:** the note says why (e.g. "board has no open jobs (posting likely closed)" or the closest title on the board). Paste the JD if you still care about the role, or recover it through Claude Desktop
- **Claude Desktop candidate:** a submitted posting shows up in Review. Confirm only a full posting; partial JDs stay listed but cannot be scored. If a complete posting was stored as partial after a heading-heuristic miss, use Recheck completeness first — that never scores
- Click the fit score for the full scoring detail (rules that fired, hard gates, extractor output, stored JD). Hover the JD match badge for every step that was tried.

Suggested routine: sync once a day, clear "Needs your pick" weekly, recover leftover "Not found" postings through Claude Desktop, and read the score-vs-outcome card once there are about 30 outcomes.

## L. Cost Notes

All job-board lookups and the Gmail API are free. Costs are OpenAI calls (and Serper after its free credits):

- Email classification: about 0.03-0.05¢ per email (minimal reasoning effort)
- Scoring a role (extraction + scoring): about 1.25¢
- Top Jobs pre-screen: a fraction of a cent per batch of alert titles; scoring a listed role about 2¢
- Next steps agent: about 0.1–2¢ per day
- Chat assistant: about 0.2–1¢ per message
- Application insights: free statistics, plus under 0.1¢ for the weekly summary
- Typical daily use (5-10 applications): a few dollars a month. The target is under $5/month overall, and the capped features (Top Jobs $2, agent $1.50, assistant $1.50, insights $0.30) can never exceed their limits

The dashboard's OpenAI cost card shows actual spend from recorded token counts, including this month's spend per feature against its cap.

## M. Important Privacy Note

Before publishing this project publicly:

- Do not commit `.env` or secrets.
- Do not commit personal resume files.
- Do not commit personal/local tracker artifacts.
- Always commit only `.env.example` (never real keys).

Gmail access is read + create drafts; the app cannot send email. Email bodies are fetched on demand and never stored. Only classifications, subjects/senders, and recovered job descriptions are kept in your local Mongo.

The optional MCP server is local stdio only. A Cursor or Claude Desktop chat that has it enabled can read compact application rows and the stored insights run, save a pasted JD as a `job_prospects` row, list applications that still need a JD, claim a recovery batch, submit a retrieved posting as a review candidate, classify talent-pool/event registrations, and open a stored scoring-audit packet. Compact read tools do not return email bodies, sender addresses, full job descriptions, or credentials. The scoring-audit packet includes the stored JD and current resume/profile for that review only. Missing-JD list rows may include submitted candidate source URLs so Claude can avoid duplicates. Saving a prospect does not create an application. Submitting a candidate does not score. Auditing a score does not change it. Assistants cannot confirm a JD or send email. A later company-scoped recovery run can attach a prospect; dashboard or JD Review confirm scores a candidate.

This repository is configured so local resume files and common secret/local artifact paths are ignored by git. You are still responsible for reviewing staged files before pushing.

## N. Development Workflow

I use Cursor's AI coding agent throughout development to accelerate implementation, testing, and iteration. I define product requirements and constraints, evaluate technical approaches, and validate changes through code review, automated tests, and hands-on use.

Key engineering priorities include preserving historical data integrity, enforcing explicit permissions for agent actions, minimizing unnecessary LLM calls, and keeping operating costs predictable.
