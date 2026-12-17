# Job Search Copilot

**[Live demo](https://kyle-job-copilot.vercel.app)** (fictional data, read-only)

**TypeScript monorepo** · Express API · React + Vite · MongoDB · Chrome MV3 extension · MCP server (stdio) · OpenAI Responses API · about 1,400 Vitest tests

A full-stack job application management platform with MCP-powered AI integrations, persistent workflow orchestration, and evidence-based job description matching.

Built with React, TypeScript, Node.js, and MongoDB, Job Search Copilot integrates Gmail application tracking, job-fit analysis, and a custom Model Context Protocol (MCP) server that enables AI assistants to interact with structured application data and backend workflows.

The system coordinates long-running JD recovery through persistent queues, atomic leasing, retry policies, and duplicate prevention. Ambiguous matches remain subject to human review, while evaluation history and source evidence are preserved for auditing.

The scorer is checked against what actually happened: the insights panel tests whether higher fit scores line up with real callbacks, and every scoring fix starts as a failing test built from a real stored job posting. Assistants can audit scores and propose rescores through MCP, but nothing changes until I approve it in the dashboard.

Designed as a practical application for exploring reliable AI-assisted workflows, backend integration, and human-in-the-loop automation.

## Architecture

![Architecture: React dashboard and Chrome extension over a Node.js TypeScript API, with MongoDB, Gmail, and MCP](docs/screenshots/architecture.svg)

Illustrative architecture based on this README, not a complete internal service diagram. The MCP server is a local stdio process that calls the same API services as the dashboard — it is not a second backend.

## Screenshots

Sample UI from a fictional search (placeholder candidate and companies). No live inbox data. The same dashboard is clickable in the [live demo](https://kyle-job-copilot.vercel.app).

### Daily next steps and interviews

![Dashboard with next steps, upcoming interviews, and application counts](docs/screenshots/dashboard-next-steps.jpg)

The dashboard opens on what needs you today: ranked next steps with optional drafts (reply, prep, follow-up, thank-you), a waiting-on-you list with due dates, confirmed interview times, and application counts for the window. Interview counts one application that reached a screen, not extra rounds. Drafts are created in Gmail only after you approve; nothing is sent.

### Application tracking and JD review

![Application table with company, status, fit score, and JD match](docs/screenshots/application-tracking.jpg)

Gmail applications are grouped by company and role. Each row shows current status and furthest stage, a blind fit score, how the job description was matched, and whether the row is on the tracker. Ambiguous postings stay in "Needs your pick" until you confirm on the dashboard or on **JD Review** (`/jd-review`). Missing postings are marked not found instead of being guessed.

### Application insights

![Application insights: ranked traits worth acting on, with actual vs expected counts](docs/screenshots/application-insights.png)

Insights open on what's worth acting on: traits ranked by how much they would change what you apply to, weighted by how much data backs them. Each line shows the actual count against what applications sent the same months got, across two outcomes, callbacks and rejections within two days. Below that are coverage counts and descriptive rates by seniority and degree. The numbers are a sketch of one search, not a hiring rule.

### Fit, patterns, and scoring adjustments

![Fit-score callback bars, role-type pattern, and a proposed scoring adjustment](docs/screenshots/insights-fit-and-adjustments.jpg)

The same panel checks whether higher fit scores lined up with more callbacks, flags patterns such as specialized AI / FDE roles, and can propose a small scoring adjustment for future roles. Approved adjustments never rewrite existing scores.

## Engineering Highlights

- **MCP without a second backend.** Cursor and Claude Desktop talk to the existing Gmail, evaluation, recovery, and insights services over stdio. Compact tools return allowlisted fields only. Assistants can audit a score and propose a deterministic rescore with the current rules, but a proposal is all it is: score revisions go live only after dashboard approval, a second identical proposal is refused, and nothing sends email.
- **Scores audited against real outcomes.** Fit is capability ± survivability − gap dock, with hard gates. A scored row is never rewritten by later syncs, recovery, or MCP. When an audit finds a bad score, the fix starts with a regression test rebuilt from that application's stored posting, confirmed to fail on the old code, then the rule change, then a replay of the stored scores through the new rules (no new LLM calls). Examples are in `apps/api/src/tests/unit/fixtures/`.
- **Insights ranked by what's worth acting on.** Callbacks are rare events, so with a few hundred applications a pass/fail significance test says almost nothing. Each trait is ranked by value (how many postings it touches, how big the gap is, whether you can act on it) times evidence (how surprising the count is against what applications from the same months got), so a trait that only tracks *when* you applied can't rank. A second outcome, rejection within two days, gives hundreds of data points per trait instead of a handful.
- **Persistent recovery orchestration.** Missing-JD search uses a Mongo-backed queue with atomic leases, retry schedules, and duplicate-URL prevention. Overlapping sessions cannot claim the same application. Progress survives chat history.
- **Evidence before scoring.** Submitted postings store an immutable evidence snapshot and a shadow recommendation. Shadow mode never confirms or scores. You confirm in JD Review; historical scores stay frozen.
- **Identity and non-job handling.** Gmail mail is grouped into applications by company and role, re-applications after a rejection split into new rows, untitled confirmations are matched to the posting saved that day, and program labels ("Cohort 3") are never treated as job titles. Security codes and sign-in links are auth steps, not proof you applied. Unsent drafts in an employer thread are ignored, so a follow-up you saved in Gmail is never read as a new employer reply. Talent-pool or event registrations are an explicit `not_a_job_posting` class, distinct from `not_found`.
- **Costs that can't run away.** Every paid feature has a hard monthly cap. A one-time company-size lookup used plain parsing of search snippets instead of an LLM call, with a dollar cap, a dry run first, per-query usage recording, and a cache so no company is searched twice.

Current MCP tools and the human-in-the-loop rules are in [MCP for Cursor and Claude Desktop](#mcp-for-cursor-and-claude-desktop). Recovery contracts and Cursor / Claude Desktop setup are in [docs/MCP.md](docs/MCP.md).

## How It's Built

I build with AI coding agents every day (Cursor, Claude Code, and Claude Desktop through this repo's own MCP server). I write the requirements and constraints, pick between approaches, and review every diff before I commit.

The loop that keeps the scorer honest:

1. Use the app for real applications. When a score looks wrong, Claude pulls the stored scoring packet over MCP and explains which rule fired.
2. Rebuild the failing case as a test from the stored posting, and confirm it fails on the current code before touching any rule.
3. Fix the rule, run the full suite (about 1,400 Vitest tests), and replay stored scores through the new rules without new LLM calls.
4. The replay produces a proposed revision. I approve it in the dashboard, or it stays proposed.

Recent examples: a preferred-only enterprise IAM mention docking a role as if it were required; "React, Vue, etc." lists read as "needs all of them"; a required language charged three times in one score; "working from designs in Figma" treated as a design-portfolio requirement; "2 years in formal, full-time roles" not flagged against contract and residency experience.

Engineering priorities: preserve historical data, require explicit approval for agent actions, avoid LLM calls where plain code works, and keep operating costs predictable.

## What I'd Build Next

- **An eval set for the scoring model.** Rule fixes already ship with regression tests, but the LLM step that reads a posting and scores categories has no golden set. A few dozen stored postings with expected extraction fields and score ranges, run on every prompt or model change, would catch drift the rule tests can't.
- **CI on every push.** Run the unit suite in GitHub Actions and the integration tests against an in-memory MongoDB, after fixing or quarantining the handful of older calibration tests that currently fail.
- **Calibration from outcomes, not just ranking.** Insights already rank which traits matter. The next step is a monthly report comparing each score band's real callback rate to what the band promises, so the tier cutoffs move with evidence instead of by hand.
- **A hosted, multi-user version.** Today it runs locally for one person with their own Gmail and MongoDB. Hosting it means per-user OAuth, tenant isolation in the data layer, and moving the per-feature budgets from one wallet to per-user caps.

## A. Project Overview

The app ingests job posts (pasted text, URL, or a one-click capture from the Chrome extension), extracts structured data, scores fit conservatively, recommends whether to apply, suggests a resume, and supports on-demand generation of application materials.

A Gmail dashboard reads application emails, groups them into applications with their current status, recovers the original job description, and scores it blind to the outcome so you can see whether the fit score predicts real results.

A low-cost agentic layer sits on top: a daily agent that finds next steps (follow-ups, thank-yous, interview prep) and an on-demand chat assistant. Email drafts and most tracker changes wait for approval. Silent applications auto-lapse in the tracker (and un-lapse if a later email shows progress); the app never sends email (see "Agentic layer" in [docs/FEATURES.md](docs/FEATURES.md)).

It is designed as an operator assistant, not an autonomous applier.

## B. Features

Each line is a summary; the full behavior is in [docs/FEATURES.md](docs/FEATURES.md).

- **Triage:** paste text, a URL, or capture from the Chrome extension; structured extraction; conservative fit score with explicit hard gates; recommendation is the score tier (Strong apply 80+, Apply 65+, Stretch 50+, Weak); resume pick between `BASE`, `AI`, and `FDE`
- **Gmail dashboard:** read-only Gmail plus draft creation (never send); emails grouped into applications by company and role, with status, furthest stage, and interview rounds; applications with no confirmation email shown from the tracker; security-code / sign-in-link mail and unsent drafts are not treated as application updates
- **Blind JD recovery:** finds the original posting from the email, company boards, free ATS APIs, then budgeted web search; verifies it is the same job before scoring; the scorer never sees the outcome
- **Upcoming interviews and prep:** confirmed times from email, reschedules handled, and a stored prep brief per interview
- **Next steps agent:** daily rules find follow-ups, thank-yous, prep, and pending replies; one budgeted model call ranks them and drafts email, which you approve
- **Chat assistant:** read-only lookup tools; any action is a card you approve, run once
- **Application insights:** traits ranked by value × evidence across callbacks and fast rejections, compared within the same months; strict named tests before any scoring proposal
- **Score audits and revisions:** click any score for the full breakdown; rule fixes replay stored scores without new LLM calls and arrive as proposals you approve
- **MCP server:** Cursor and Claude Desktop use the same services over stdio. Tools can save a JD, mark a saved posting applied, link a prospect to an application, recover missing JDs, audit scores, propose a correction or rescore, and run a capped company-size lookup. Score revisions go live only after dashboard approval; nothing confirms a JD or sends email ([docs/MCP.md](docs/MCP.md))
- **Top Jobs:** daily scan of job-alert emails, pre-screened cheaply, a few budgeted scorings per run
- **Tracker:** confirm-applied flow, editable dates, spreadsheet import, auto-lapse after 30 days of silence
- **Cost controls:** every paid feature has a hard monthly cap, and a cost card shows spend against it

## C. Repo Structure (High-Level)

- `apps/api/` - Express API, scoring/rules/orchestration, Gmail sync and JD recovery, import/verify scripts
  - `src/services/gmail/` - OAuth, sync, prefilter/classifier, application grouping
  - `src/services/gmail/jdRecovery/` - email evidence, ATS board APIs, posting fetchers, matching, Serper, metrics, saved prospects (`job_prospects`)
  - `src/services/llm/` - OpenAI Responses client (structured calls and the tool-calling loop), usage/cost tracking, per-feature monthly budgets
  - `src/services/agent/` - daily Next steps agent (rule-based candidates, one budgeted LLM pass, suggestions store)
  - `src/services/assistant/` - chat assistant (tools, proposal cards, thread storage)
  - `src/services/proposals/` - the only code paths that apply approved actions (tracker status, Gmail draft)
  - `src/services/topJobs/` - alert parsing, pre-screen, location/open checks, budgeted scoring
  - `src/services/insights/` - callback and fast-rejection statistics, value × evidence ranking with same-month comparison, company-size backfill, coverage and seniority tables, weekly summary
  - `src/mcp/` - MCP server (stdio): read tools, `save_job_prospect`, `list_unconfirmed_prospects`, `mark_prospect_applied`, `link_prospect_to_application`, missing-JD recovery queue, `submit_jd_candidate`, `classify_application_posting_kind`, scoring-audit tools, `propose_scoring_correction`, `rescore_application`, `repair_receipt_scores`, `backfill_company_sizes`, compact views, Cursor / Claude Desktop launch entry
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
- Static demo: `npm run build:demo` in `apps/web` builds a fictional-data dashboard into `apps/web/dist-demo` that never calls the API (`VITE_DEMO_ONLY=true`). `apps/web/vercel.json` deploys it as is. With the API running, the same demo is at `/demo`

Scripts run with `tsx`. If `npx tsx` is blocked in your environment, use `node --import tsx <file>`.

### MCP for Cursor and Claude Desktop

`npm run mcp` starts the local stdio server. Cursor and Claude Desktop call the same Gmail, evaluation, recovery, and insights services as the dashboard — not a second backend. Compact read tools return allowlisted fields only (no email bodies, senders, full JDs, or credentials).

Tools:

- **Read:** `list_applications`, `get_application_details`, `get_application_insights`, `list_unconfirmed_prospects`, `list_missing_job_descriptions`, `get_jd_recovery_progress`, `list_scored_applications_for_audit`, `get_scoring_audit_context`
- **Prospects:** `save_job_prospect` stores a pasted JD (does not create an application by itself). `mark_prospect_applied` records applied / not applied (many ATSs never email). `link_prospect_to_application` attaches a saved JD when the automatic company/title match missed
- **JD recovery:** `claim_next_jd_recovery_batch`, `submit_jd_candidate`, `record_jd_recovery_outcome`, `classify_application_posting_kind`. Submit never scores; you confirm a full posting in the dashboard or **JD Review**
- **Scores:** `propose_scoring_correction` and `rescore_application` create a proposed revision only. `repair_receipt_scores` finds scores computed from a confirmation-page "JD" (`apply: false` lists them)
- **Insights:** `backfill_company_sizes` is a dry run by default; a real run is one web search per unknown company, capped by dollars and remaining Serper credits

Assistants can propose changes. Score revisions go live only after you approve them in the dashboard. Nothing confirms a JD, approves a revision, queries Gmail live, creates drafts, or sends email. Recovery loops, evidence rules, and Cursor / Claude Desktop setup are in [docs/MCP.md](docs/MCP.md).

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

The app works with three resume variants:

- `BASE`: your general resume, used by default.
- `AI`: a specialized variant, used when a posting's core work matches its focus. It's named for applied-AI roles, but it can be any second track you apply to, such as data, mobile, or infrastructure.
- `FDE`: a variant for integration, internal-tools, and client-facing delivery roles (forward deployed, solutions, implementation).

Put them in `apps/api/data/resumes/` (or point `RESUME_CONTEXT_DIR` elsewhere) using these filenames:

- `base_resume.txt` or `base_resume.pdf`
- `ai_resume.txt` or `ai_resume.pdf`
- `fde_resume.txt` or `fde_resume.pdf`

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

Edit these to describe your own resumes.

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
4. Click "Sync now" (the dashboard also syncs on load if the last sync is over 15 minutes old). While the API runs it also syncs in the background every `GMAIL_AUTO_SYNC_MINUTES` (default 15, `0` disables); a manual sync resets that timer, and only new emails and new applications cost anything. Unsent drafts are skipped, so a follow-up saved in an employer thread is not classified as a new reply from the company. Recovery starts automatically after each sync and scores up to `JD_RECOVERY_MAX_PER_RUN` roles per run. "Recover JDs" starts a run by hand.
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
- Company-size backfill (optional, one time): one Serper query per company with unknown size, no OpenAI calls. About 350 companies used about 350 free credits (roughly $0.35 at paid rates)
- Typical daily use (5-10 applications): a few dollars a month. The target is under $5/month overall, and the capped features (Top Jobs $2, agent $1.50, assistant $1.50, insights $0.30) can never exceed their limits

The dashboard's OpenAI cost card shows actual spend from recorded token counts, including this month's spend per feature against its cap.

## M. Important Privacy Note

Before publishing this project publicly:

- Do not commit `.env` or secrets.
- Do not commit personal resume files.
- Do not commit personal/local tracker artifacts.
- Always commit only `.env.example` (never real keys).

Gmail access is read + create drafts; the app cannot send email. Email bodies are fetched on demand and never stored. Only classifications, subjects/senders, and recovered job descriptions are kept in your local Mongo.

The optional MCP server is local stdio only. A Cursor or Claude Desktop chat that has it enabled can read compact application rows, unconfirmed prospects, and the stored insights run; save a pasted JD as a `job_prospects` row; mark that posting applied or not applied; link a prospect to an application; list applications that still need a JD; claim a recovery batch; submit a retrieved posting as a review candidate; classify talent-pool/event registrations; open a stored scoring-audit packet; propose a scoring correction or rescore (dashboard approval required); list or repair confirmation-page scores; and run the capped company-size lookup (one web search per company; only the company name is sent). Compact read tools do not return email bodies, sender addresses, full job descriptions, or credentials. The scoring-audit packet includes the stored JD and current resume/profile for that review only. Missing-JD list rows may include submitted candidate source URLs so Claude can avoid duplicates. Saving a prospect does not create an application by itself. Submitting a candidate does not score. Auditing a score does not change it. Assistants cannot confirm a JD, approve a score revision, or send email. A later company-scoped recovery run can attach a prospect; dashboard or JD Review confirm scores a candidate. Full tool list: [MCP for Cursor and Claude Desktop](#mcp-for-cursor-and-claude-desktop).

This repository is configured so local resume files and common secret/local artifact paths are ignored by git. You are still responsible for reviewing staged files before pushing.
