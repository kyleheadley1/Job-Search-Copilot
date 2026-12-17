# Changelog

Scoring and data fixes, newest first. Each scoring fix ships with a regression test built from a real stored posting.

## Scoring (November 2026)

- A required language is charged once. The capped stack fit already covers it, so the 13-point backend-language dock no longer stacks on top, and functional overlap is no longer capped for it
- Open example lists in parentheses ("a frontend framework (React, Vue, etc.) and a server-side language (Python, Node, etc.)") are any-of choices, not a conjunction of all four. Rust, Kotlin and Swift join the any-of language catalog
- "N years in formal, full-time work environments" is flagged when your profile's formal full-time engineering years fall short (contract and residency work may not count at the screen): a 10-point dock and a plain risk note. A bare "Type: Full-time" line is ignored
- Building from someone else's Figma designs is ordinary frontend work, not a design-portfolio requirement
- A preferred-only enterprise IAM mention no longer docks a role; solutions-engineer titles with heavy building work aren't capped as adjacent roles
- A headquarters city on the company card no longer fires the location gate for a multi-location posting, and a product team named in the title is not read as a staffing agency when the listing company appears in the body

## Data integrity
- Tests can no longer touch your real database: under vitest, `getDb()` refuses to connect unless a test harness injected an isolated DB. A JD recovery test had been writing fixture jobs into the tracker through the auto-add step; those rows were removed
- Score snapshots saved under the old recommendation labels ("Yes", "If quick", "Skip") are shown with the current tier label on read; the stored scores are unchanged

## Scoring (earlier)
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

## Gmail dashboard
- Unsent drafts in a tracked thread are skipped, so a follow-up saved in Gmail is never classified as a new employer reply
- Security codes and sign-in links are not treated as proof an application was submitted
- Calendar invites Gmail renames for new senders ("Invitation from an unknown sender: …") are recognised as interviews; older dropped invites are re-checked automatically
- Applications split by a mangled company name are merged when they share the same company email domain
- A new booking after the previous round's interview was held starts the next round, so a follow-up meeting isn't folded into the recruiter screen
- Interview confirmation phrasing ("your interview with … is confirmed", recruiter/initial screen) is recognised as application mail. A meeting title is not stored as the job title, so it doesn't create a fake opening
