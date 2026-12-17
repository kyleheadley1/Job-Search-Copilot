# MCP for Cursor and Claude Desktop

Back to the [README](../README.md).

The MCP server is **local** stdio so Cursor or Claude Desktop can talk to the existing API services — without a second copy of the product logic. It can save a pasted JD as a prospect, mark it applied, link it to an application, recover missing postings through a persistent queue, classify non-job registrations, audit stored scores, and propose a correction or rescore for dashboard approval. An end-to-end live test confirmed a saved prospect can auto-attach and produce a frozen fit score, with `foundVia: "prospect"` and `matchSignals: ["prospect_auto_attached"]`. A later live test confirmed a retrieved posting can be submitted, confirmed in the dashboard, and scored, with `foundVia: "mcp"`.

**Why this shape**

- Start with a server Cursor or Claude Desktop can call, not an in-app MCP client. The web Ask assistant already has its own tools; duplicating that as an MCP client was out of scope.
- Reuse `getGmailApplications`, stored evaluations, insights, and the existing JD recovery / scoring pipeline. Do not query Gmail live from MCP, do not re-run insights, and do not invent a second database layer.
- Keep the write surface small. A Cursor or Claude Desktop chat cannot confirm a JD, approve a score revision, create drafts, query Gmail live, or sync mail. `save_job_prospect` does not create an application by itself; `mark_prospect_applied` can add a tracker row when you say you applied (many ATSs never email). `submit_jd_candidate` never scores; it only queues a candidate for dashboard or JD Review. The recovery queue records search progress and leases; it never confirms or scores. Scoring-audit reads do not change a score; `propose_scoring_correction` and `rescore_application` only create a proposal.
- Return explicit field allowlists (compact rows, not Mongo documents with secrets stripped). Compact read tools keep email bodies, sender addresses, full JDs, and credentials off the wire. `get_scoring_audit_context` is the exception that returns the stored JD and current resume/profile so an auditor can review a score.
- Trust model is the same as `npm run dev`: the MCP client launches the process as the OS user, which loads the root `.env` and `MONGO_URI` / `MONGO_DB_NAME`. There is no extra login.

**Read tools and saved prospects**

- `list_applications` — compact application rows (company, role, status, dates, optional fit total), filterable by text/status/lookback
- `get_application_details` — one application: stage, last few email subjects, interview rounds, action summary, fit totals, and recovery provenance (`foundVia`, `matchSignals`). No bodies, senders, posting URLs, candidate text, or JD text
- `get_application_insights` — the **stored** latest insights run (timestamp, headline/conclusion, coverage counts, sample sizes). Does not Re-run or call OpenAI
- `list_unconfirmed_prospects` — saved JDs that still need an answer (`needs_answer`) or were marked applied with no matching email yet (`applied_no_email`). Ask the user about each `needs_answer` row, then record it with `mark_prospect_applied`
- `save_job_prospect` — Claude extracts company and title from the pasted JD (aggregator pastes are the usual input) and passes the original text plus optional location, seniority, requisition ID, URL, and salary. URL and requisition ID are optional and are not required for automatic matching. Raw text is stored separately from a deterministically cleaned copy (aggregator UI clutter stripped, no second LLM call). The save does not create an application by itself. New saves are assumed applied unless `applied: false`. The tool returns `matchStatus` (`awaiting_gmail_application`, `queued_for_scoring`, `pending_review`, `scored`, or `unmatched`) and a `note` — report that, not a guessed “saved and evaluated.” Unique company/title matches may start a **company-scoped** background recovery run that can attach, score, and sync the tracker. `recoveryQueued: true` means that run was started or already running, not that scoring finished. `matchStatus: scored` is the only success value that means a stored fit already exists. If a recovery run is already in progress, the company-scoped request is remembered and processed when that run finishes. Gmail/API full recovery is unchanged (all pending companies in the sync window). The applications dashboard shows Gmail rows only; a standalone prospect is not an application. While an open prospect is uniquely matched to an unscored Gmail row, JD match reads “JD saved — scoring” instead of “Not checked yet.”
- `mark_prospect_applied` — record applied (default) or not applied. Identify by `prospectId` or company + title. When no Gmail application matches yet, the JD is scored and added to the tracker as applied in the background. `applied: false` removes a tracker row this tool created
- `link_prospect_to_application` — attach a saved prospect to an existing Gmail application the matcher missed (company or title differs). If the row is already scored, this only links it; otherwise it scores from the saved JD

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

The audit tools do not call OpenAI and do not change evaluations, tracker rows, insights, or weights. Claude's audit is not ground truth.

**Score proposals and repairs**

- `propose_scoring_correction` — evidence-backed correction to an allowlisted scoring input (years minimum, inferred seniority, mixed-stack vs exclusive language, or role lane). Requires the application key, current evaluation fingerprint, original and proposed values, and JD quotes from the stored posting. The engine recomputes the score; a numeric score you supply is ignored. Creates a proposed revision only
- `rescore_application` — replay one stored score through the current rules (no new LLM call) and create a proposed revision. Returns `NO_CORRECTION` when the current rules give the same score. Role-lane changes need `allowRoleLaneChange` after explicit review
- `repair_receipt_scores` — find scored applications whose stored "JD" is really a confirmation page (which inflates fit). `apply: false` (default) only lists them; `apply: true` withdraws those scores, marks the rows for recovery again, and starts a recovery run

Score revisions go live only after you approve them in the dashboard. Assistants cannot approve a revision.

**Company size**

- `backfill_company_sizes` — look up headcount for companies whose postings never stated size. `dryRun` (default true) reports how many companies would be searched and the maximum cost. A real run is one web search per company, capped by `capUsd` (default $2) and remaining Serper credits, with no LLM call. Results are cached so no company is searched twice. Get the user's go-ahead before `dryRun: false`, then rerun insights.

**Gmail evidence limits**

- Stored `gmail_messages` have subject, from, and classifier role only — never bodies. Many confirmation and rejection emails name only a generic title ("Software Engineer II") and carry no job ID, team, requisition, or original application URL. MCP already returns subjects on details; nothing useful is sitting in Mongo unused. Gmail permissions and the stored-message shape are unchanged

**What MCP does not do**

- Score at the moment of capture, or run a full 120-day recovery across unrelated companies when a prospect is saved
- Auto-score a submitted JD candidate, pick among competing postings, overwrite a scored evaluation, approve a score revision, confirm a JD, query Gmail live, create drafts, or send email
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
