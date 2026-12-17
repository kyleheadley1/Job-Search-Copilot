# Features in detail

The full behavior reference behind the summary in the [README](../README.md). MCP tools and recovery contracts are in [MCP.md](MCP.md); scoring and data fixes are in the [changelog](../CHANGELOG.md).

**Triage and prep**

- Structured job extraction from pasted text/URL inputs
- Conservative fit scoring: capability ± survivability adjustment − gap dock, with explicit hard gates and rule penalties
- Recommendation is the score tier, nothing else: Strong apply (80+), Apply (65–79), Apply but weak (stretch) (50–64), Weak (under 50, including hard-gated roles, which are capped at 25 and show the gate reason)
- Resume recommendation between three variants: `BASE` (general), `AI` (applied AI), and `FDE` (integrations and client-facing delivery). See [section H of the README](../README.md#h-make-it-yours-resumes-and-profile). Older records may show legacy `SWE`/`SIE`/`EARLY_CAREER`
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
- Free rule-based prefilter, then an LLM classifier: applied, assessment, interview, rejected, offer, other. Calendar invites from company domains count as interviews. Security codes and sign-in links are not application confirmations. Unsent drafts are skipped so a follow-up saved in an employer thread is never read as a new employer reply
- Groups emails into applications by company and role, tracks status and the furthest stage reached (e.g. "rejected after interviewing"), and flags estimated applied dates when no confirmation email exists. Two openings at one company stay separate when their titles name different specialties ("Data Products" vs "AI Platform"), and a bare "Software Engineer" email only joins an opening when exactly one matches. Meeting or stage names ("Initial Screen Call", "Phone Interview") are not treated as job titles- Interview rounds: each interview email gets a small extra LLM read for the round number, what the round is and who it's with. Emails about the same round (invite, calendar invite, reschedule) are grouped together, and the status shows "Recruiter screen", "2nd round", "3rd round · technical with Jane Doe", or "rejected after 2nd round". Each sync also backfills round details for older interview emails, whatever their age
- Interview vs interviewing: the "Interview" status card counts applications that reached an interview in the window. Being actively in process is shown separately: an "Interviewing" pill (an open application with an upcoming interview or interview email in the last 21 days, otherwise "Interviewed") and an "Interviewing now" list in the upcoming interviews card
- Upcoming interviews: the top of the dashboard lists confirmed interview times from the last 60 days of email, soonest first, with company, role, round, date and time (with a "Today" / "Tomorrow" / "In N days" badge). Reschedules replace the earlier time; cancelled interviews and rejected roles drop off. Times stated without a timezone use `USER_TIMEZONE` (defaults to your machine's zone)
- Scoring details: click any fit score to open the full breakdown: category scores, survivability, hard gates and the rules that fired, penalties, extractor output and the stored JD. Scores given before this snapshot existed can be audited with "Run diagnostic re-score", which re-runs the stored JD and saves the result separately. The original score never changes
- Matches applications to tracker rows and suggests status updates (e.g. "Update to Rejected"). A row matches on company (exact, or the shorter name leading the longer word for word, so "Acme" = "Acme Finance"), a similar role, and applied dates within 21 days
- Scored applications with no tracker row are added to the tracker automatically, once, from the stored score (never re-scored), with their Gmail status history
- Interview prep: "Prep" on an upcoming interview opens a short brief (company bio, the round, likely questions with what to say, your strongest matches and weak spots, questions to ask). It's generated once per application, stored, and never feeds the score. Answers are kept to complete sentences. The brief can be read as sections, a minimal page, tabs, rehearsal flip cards, or an atmospheric layout
- 7- or 30-day window. Syncing again only processes new mail. The window stats are a cohort: Applied counts applications sent in the window, and Rejected counts rejections among those, with a separate "received in window" count
- Applications that never sent a confirmation email still show up: a tracker row marked applied that no email has matched appears with a "No email yet · from tracker" note and its tracker score. A later email takes the row over instead of creating a duplicate. These rows are dashboard-only, so they can't feed prospect matching or auto-add
- Re-applications and program labels: an application sent after a rejection at the same company starts a new row; an untitled confirmation weeks after the first one is matched to the posting saved that day; "Cohort 3"-style labels and stage names are never treated as job titles
- Stale suggestions (thank-yous or prep for rejected or closed applications) are hidden from Next steps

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
- Scoring audit: sample stored scores, open a scoring packet
- `propose_scoring_correction` and `rescore_application`: create a **proposed** revision only. It goes live only after you approve it in the dashboard; a duplicate proposal is refused
- Mark a saved posting applied or not applied (many ATSs never email), list saved postings still waiting for confirmation, and link a prospect to an application
- `repair_receipt_scores`: list (or withdraw) scores computed from a confirmation-page "JD"
- `backfill_company_sizes`: dry run by default; a real run searches once per unknown company within a dollar cap and remaining Serper credits
- Assistants cannot confirm a JD, approve a score revision, send email, or query Gmail live. Confirm and approval stay in the dashboard / JD Review. Details: [MCP for Cursor and Claude Desktop](MCP.md)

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
- "What's worth acting on" leads the card: traits ranked by value × evidence across two outcomes, callbacks and rejections within two days of applying. Each line shows the actual count against the count expected from applications sent the same months, with a strong / moderate / weak evidence label. Yes/no traits show once, and "Unknown" buckets are coverage gaps, not ranked
- Rejection speed is measured from the applied date to the first rejection email, only for applications with a confirmed applied date
- Employer size and "where the posting lives" are filled in where possible: headcount lines in the stored posting text, seed / Series A-B language, a size known for one application shared with the company's others, the hiring system read from the application emails' sender domain (ashbyhq.com → Ashby), and an optional one-time company-size lookup cached per company
- The named tests stay strict: Fisher's exact test with a false-discovery correction across all patterns, at least 15 applications on each side, enough responses, and a gap of 10+ points before anything is called conclusive. Only conclusive, pre-apply traits become scoring proposals
- Conclusive patterns that are knowable before you apply become proposal cards. Nothing changes until you approve one; approved adjustments apply only to roles scored from then on (±4 each, ±8 total, never on hard-gated roles), show up as "Your history" in the scoring details, and stay frozen with that role. Existing scores never change, and you can turn an adjustment off at any time
- Runs weekly after a Gmail sync, or on demand with Re-run. The statistics are free; an optional plain-English summary uses a $0.30/month cap (`INSIGHTS_MONTHLY_BUDGET_USD`), well under a cent per run
- The older fit-score-by-outcome detail is folded into the card
- From Gmail, an application counts as reaching a person when a call or interview was booked (a calendar invite or a confirmed time), or when an employer's person (not an automated sender) emailed about an interview. A staffing agency's own screening call doesn't count; it only counts once the agency books an interview with the employer (hiring manager, technical, team, onsite or final round) or an offer. Leftover invites that can't be tied to a role don't count as an extra application when that company already has one
- The tracker's "Heard back?" button in the status column cycles through Heard back ✓ (a call or interview happened, e.g. a phone screen with no email trail), No call ✕ (none happened, whatever Gmail shows) and unmarked. For mail from before Gmail was connected, run the Gmail backfill (see [section K of the README](../README.md#k-gmail-dashboard--jd-recovery-setup))

**Dashboard metrics**
- Where the JDs came from: verified and candidate counts per source (email, company boards, Serper, pasted), with Serper usefulness and budget
- OpenAI cost: today, last 7 days, this month (with per-feature caps), per scored role, per email, and by feature, estimated from OpenAI-reported token counts
- A low-budget warning when 20% or less of the Serper budget is left

**Look and feel**

- Three themes from the picker in the top bar: Paper (default: warm cream paper, ink text, terracotta accent, serif headings), Dark (indigo), and Classic dark (the original). The choice is remembered per browser
- Score pills always keep their tier colors (green 80+, blue 65+, amber 50+, red below) in every theme
