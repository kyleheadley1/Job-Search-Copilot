import { appliedAtIso } from "../../lib/trackerAutoArchive.js";
import type { JobRecord, JobStatus } from "../../types/job.js";
import { jobsRepository } from "../jobs/jobs.repository.js";
import type { ActionType } from "./actionRequest.js";
import {
  displayCompanyName,
  platformAccountId,
  resolveCompanyKey,
} from "./companyIdentity.js";
import { isAtsSender, isFreemailSender, type EmailEventType } from "./gmailClassifier.js";
import { gmailMessagesRepository, type StoredGmailMessage } from "./gmailMessages.repository.js";
import { buildInterviewRounds, type InterviewRound } from "./interviewRounds.js";

export type ApplicationStatus = "applied" | "assessment" | "interviewing" | "rejected" | "offer";

export type AppliedAtSource = "email" | "tracker" | "estimated";

export type ApplicationEmail = {
  id: string;
  subject: string;
  from: string;
  date: string;
  eventType: EmailEventType;
  gmailUrl: string;
  /** Interview round this email belongs to. */
  round?: number;
};

export type GmailApplication = {
  key: string;
  company: string;
  role: string | null;
  /**
   * First "applied" email, else the tracker's applied date, else the earliest email (the application
   * happened on or before it). Later status emails only move lastUpdateAt.
   */
  appliedAt: string;
  appliedAtKnown: boolean;
  appliedAtSource: AppliedAtSource;
  status: ApplicationStatus;
  /** Most advanced stage reached, ignoring a later rejection (interview → rejected stays "interviewing"). */
  furthestStage: Exclude<ApplicationStatus, "rejected">;
  /** Interview rounds in order; the last one is the furthest round reached. */
  interviewRounds: InterviewRound[];
  /** Still open with an upcoming interview or recent interview activity, as opposed to merely having interviewed. */
  activelyInterviewing: boolean;
  lastUpdateAt: string;
  emails: ApplicationEmail[];
  trackerJobId?: string;
  trackerStatus?: JobStatus;
  trackerTitle?: string;
  suggestedStatus?: JobStatus;
  /** The latest open request for the candidate to do something (schedule, reply, assessment, offer). */
  actionNeeded?: PendingAction;
  /** Dashboard-only row built from a tracker entry that no email has matched yet. */
  noEmail?: boolean;
  /** Tracker score for a noEmail row (there is no Gmail evaluation to rescore yet). */
  trackerFit?: { total: number; recommendation?: string; recommendedResume?: string };
};

export type PendingAction = {
  emailId: string;
  threadId: string;
  type: ActionType;
  summary: string | null;
  deadline: string | null;
  receivedAt: string;
  gmailUrl: string;
};

const EVENT_TO_STATUS: Record<Exclude<EmailEventType, "other">, ApplicationStatus> = {
  applied: "applied",
  rejected: "rejected",
  interview: "interviewing",
  assessment: "assessment",
  offer: "offer",
};

const STAGE_RANK: Record<GmailApplication["furthestStage"], number> = {
  applied: 0,
  assessment: 1,
  interviewing: 2,
  offer: 3,
};

/** Same-timestamp tie-break: the more advanced/final event wins. */
const EVENT_WEIGHT: Record<EmailEventType, number> = {
  other: 0,
  applied: 1,
  assessment: 2,
  interview: 3,
  rejected: 4,
  offer: 5,
};

/** Normalized company key; known aliases collapse (Evolent → evolent health). */
export const normalizeCompany = (name: string): string => resolveCompanyKey(name);

const ROLE_STOPWORDS = new Set([
  "a", "an", "and", "the", "of", "for", "to", "in", "at", "with", "on", "i", "ii", "iii", "1", "2", "3",
  "remote", "hybrid", "onsite", "us", "usa", "new", "grad", "position", "role",
]);

const ROLE_SYNONYMS: Record<string, string> = {
  sr: "senior",
  jr: "junior",
  swe: "software engineer",
  sde: "software development engineer",
  dev: "developer",
  eng: "engineer",
  fullstack: "full stack",
  "full-stack": "full stack",
};

export const roleTokens = (role: string): string[] => {
  const expanded = role
    .toLowerCase()
    .replace(/[^a-z0-9+#\- ]+/g, " ")
    .split(/\s+/)
    .map((t) => ROLE_SYNONYMS[t] ?? t)
    .join(" ")
    .replace(/-/g, " ");
  return [...new Set(expanded.split(/\s+/).filter((t) => t && !ROLE_STOPWORDS.has(t)))];
};

/** Words most engineering titles share; they can't tell two openings at one company apart. */
const GENERIC_ROLE_TOKENS = new Set([
  "software", "engineer", "engineering", "developer", "development", "senior", "junior", "staff",
  "principal", "lead", "mid", "level", "product", "products",
]);

/** Tokens for comparing titles only; keys keep using roleTokens so stored keys don't change. */
const matchTokens = (role: string): Set<string> =>
  new Set(roleTokens(role.replace(/\b(front|back)[- ]end\b/gi, "$1end")));

/**
 * Share of the shorter title's words found in the other. When both titles name a specialty
 * ("Content Data Products" vs "AI Platforms and Products"), they must share one of those words.
 * If each title also has its own specialty words the other lacks ("Solutions & Infrastructure"
 * vs "Product & Experience"), treat them as different openings even when they share a family
 * prefix like "Applied AI Engineer".
 */
export const roleSimilarity = (a: string, b: string): number => {
  const ta = matchTokens(a);
  const tb = matchTokens(b);
  const loose = looseRoleSimilarity(a, b);
  if (loose === 0) return 0;
  const specificA = [...ta].filter((t) => !GENERIC_ROLE_TOKENS.has(t));
  const specificB = [...tb].filter((t) => !GENERIC_ROLE_TOKENS.has(t));
  const specificBSet = new Set(specificB);
  if (specificA.length > 0 && specificB.length > 0 && !specificA.some((t) => specificBSet.has(t))) return 0;
  const onlyA = specificA.filter((t) => !specificBSet.has(t));
  const onlyB = specificB.filter((t) => !new Set(specificA).has(t));
  if (onlyA.length > 0 && onlyB.length > 0) return 0;
  return loose;
};

/** Plain word overlap, generic words included. */
export const looseRoleSimilarity = (a: string, b: string): number => {
  const ta = matchTokens(a);
  const tb = matchTokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  return shared / Math.min(ta.size, tb.size);
};

const ROLE_MATCH_THRESHOLD = 0.6;

const gmailUrl = (threadId: string) => `https://mail.google.com/mail/u/0/#all/${threadId}`;

type Group = {
  companyKey: string;
  company: string;
  role: string | null;
  messages: StoredGmailMessage[];
};

type CompanyBucket = { company: string; roled: Group[]; unroled: StoredGmailMessage[] };

const wordPrefix = (short: string, long: string) => long.startsWith(`${short} `);

/**
 * Role-less mail (calendar invites, recruiter notes) often names the company differently
 * ("Seso Labor" vs "Seso"). Fold such a bucket into the one other company it is a word-prefix variant of.
 */
const mergeRoleLessVariants = (byCompany: Map<string, CompanyBucket>) => {
  for (const [key, bucket] of [...byCompany]) {
    if (bucket.roled.length > 0) continue;
    const targets = [...byCompany.keys()].filter(
      (other) => other !== key && byCompany.get(other)!.roled.length > 0 && (wordPrefix(other, key) || wordPrefix(key, other)),
    );
    if (targets.length !== 1) continue;
    byCompany.get(targets[0]!)!.unroled.push(...bucket.unroled);
    byCompany.delete(key);
  }
};

const SENDER_DOMAIN_RE = /@([a-z0-9.-]+\.[a-z]{2,})\s*>?\s*$/i;

/** The employer's own mail domain, or null for ATS vendors and personal mail. */
export const companySenderDomain = (from: string): string | null => {
  if (isAtsSender(from) || isFreemailSender(from)) return null;
  return from.match(SENDER_DOMAIN_RE)?.[1]?.toLowerCase() ?? null;
};

const bucketDomains = (bucket: CompanyBucket): Set<string> => {
  const domains = new Set<string>();
  for (const m of [...bucket.unroled, ...bucket.roled.flatMap((g) => g.messages)]) {
    const d = companySenderDomain(m.from);
    if (d) domains.add(d);
  }
  return domains;
};

/**
 * The classifier sometimes names the company from the sender domain ("SesolaBor" for sesolabor.com).
 * Fold a role-less bucket into the one other company that has mail from the same domain.
 */
const mergeRoleLessBySenderDomain = (byCompany: Map<string, CompanyBucket>) => {
  for (const [key, bucket] of [...byCompany]) {
    if (bucket.roled.length > 0) continue;
    const domains = bucketDomains(bucket);
    if (domains.size === 0) continue;
    const targets = [...byCompany.keys()].filter(
      (other) => other !== key && [...bucketDomains(byCompany.get(other)!)].some((d) => domains.has(d)),
    );
    if (targets.length !== 1) continue;
    byCompany.get(targets[0]!)!.unroled.push(...bucket.unroled);
    byCompany.delete(key);
  }
};

/** Meeting names the classifier sometimes reports as the role ("Initial Screen Call"). */
const STAGE_NAME_RE =
  /^(?:(?:initial|intro(?:ductory)?|recruiter|phone|video|technical|hiring\s+manager|final|onsite|on-site|first|second|third|1st|2nd|3rd|30[\s-]?min(?:ute)?)\s+)*(?:screen(?:ing)?|call|chat|interview|round|meeting|conversation)(?:\s+call)?$/i;

export const isStageNameRole = (role: string): boolean => STAGE_NAME_RE.test(role.trim());

/**
 * Program intake labels the classifier sometimes reports as the role ("Cohort 3",
 * "2027 Cohort", "Summer 2026 Batch"). They name when you'd start, not which job.
 */
const PROGRAM_LABEL_RE =
  /^(?:(?:spring|summer|fall|autumn|winter)\s+)?(?:\d{4}\s+)?(?:cohort|batch|class|intake|wave)(?:\s+(?:of\s+)?[\w-]{1,6})?$/i;

export const isProgramLabelRole = (role: string): boolean => PROGRAM_LABEL_RE.test(role.trim());

/** Not a job title: a meeting name or a program intake label. */
const isNonTitleRole = (role: string): boolean => isStageNameRole(role) || isProgramLabelRole(role);

/** True when a title is only generic engineering words ("Software Engineer") with no specialty. */
export const isGenericRole = (role: string): boolean => [...matchTokens(role)].every((t) => GENERIC_ROLE_TOKENS.has(t));

const groupMessages = (messages: StoredGmailMessage[], prospects: SavedPosting[] = []): Group[] => {
  const byCompany = new Map<string, CompanyBucket>();
  const genericRoled: Array<{ bucket: CompanyBucket; companyKey: string; m: StoredGmailMessage }> = [];
  for (const m of messages) {
    const c = m.classification;
    if (!c?.isApplicationEmail || !c.company) continue;
    const companyKey = normalizeCompany(c.company);
    if (!companyKey) continue;
    const bucket = byCompany.get(companyKey) ?? { company: c.company, roled: [], unroled: [] };
    byCompany.set(companyKey, bucket);
    if (!c.role || isNonTitleRole(c.role)) {
      bucket.unroled.push(m);
      continue;
    }
    if (isGenericRole(c.role)) {
      genericRoled.push({ bucket, companyKey, m });
      continue;
    }
    const existing = bucket.roled.find(
      (g) => g.role && roleSimilarity(g.role, c.role!) >= ROLE_MATCH_THRESHOLD,
    );
    if (existing) existing.messages.push(m);
    else bucket.roled.push({ companyKey, company: c.company, role: c.role, messages: [m] });
  }
  // A bare "Software Engineer" can't say which of several openings it belongs to.
  for (const { bucket, companyKey, m } of genericRoled) {
    const role = m.classification!.role!;
    const matches = bucket.roled.filter((g) => g.role && roleSimilarity(g.role, role) >= ROLE_MATCH_THRESHOLD);
    if (matches.length === 1) matches[0]!.messages.push(m);
    else if (matches.length > 1) bucket.unroled.push(m);
    else bucket.roled.push({ companyKey, company: m.classification!.company!, role, messages: [m] });
  }
  // Keys come from the first email's role and title; recovered JDs and tracker links are stored by key.
  const order = new Map(messages.map((m, i) => [m.id, i]));
  for (const bucket of byCompany.values()) {
    for (const g of bucket.roled) {
      const first = g.messages.reduce((a, b) => (order.get(b.id)! < order.get(a.id)! ? b : a));
      g.role = first.classification!.role!;
      g.company = first.classification!.company!;
    }
  }

  mergeEquivalentCompanies(byCompany);
  mergeRoleLessVariants(byCompany);
  mergeRoleLessBySenderDomain(byCompany);

  const groups: Group[] = [];
  for (const [companyKey, bucket] of byCompany) {
    const company = displayCompanyName(companyKey, bucket.company);
    if (bucket.unroled.length > 0 && bucket.roled.length > 1) {
      // Untitled mail in the same thread as exactly one titled application belongs to it
      // (a rejection reply on the interview thread, say), even when the company has several openings.
      const remaining: StoredGmailMessage[] = [];
      for (const m of bucket.unroled) {
        const owners = bucket.roled.filter((g) => g.messages.some((o) => o.threadId === m.threadId));
        if (owners.length === 1) owners[0]!.messages.push(m);
        else remaining.push(m);
      }
      bucket.unroled = remaining;
    }
    if (bucket.unroled.length > 0) {
      if (bucket.roled.length === 1) bucket.roled[0]!.messages.push(...bucket.unroled);
      else groups.push({ companyKey, company, role: null, messages: bucket.unroled });
    }
    for (const g of bucket.roled) {
      g.companyKey = companyKey;
      g.company = company;
      groups.push(g);
    }
  }
  return splitByPostingAppliedAround(splitReapplications(groups), prospects);
};

/** A job description the user saved, with when they said they applied (or saved it). */
export type SavedPosting = {
  company: string;
  title: string;
  /** YYYY-MM-DD the user marked applied, if any. */
  appliedAt?: string;
  createdAt: string;
  notApplied?: boolean;
};

/** A saved posting counts as "around" an email when its applied/saved date is this close. */
const POSTING_MATCH_DAYS = 2;

const postingDateMs = (p: SavedPosting): number =>
  p.appliedAt ? Date.parse(`${p.appliedAt}T12:00:00.000Z`) : Date.parse(p.createdAt);

/**
 * Untitled confirmations ("Thank you for applying to Mercury") can't say which opening they are.
 * When a later one arrives within a couple of days of a saved posting at the same company whose
 * title differs from the existing application's role, it's a new application for that posting:
 * split it (and what follows) into its own group under the posting's title.
 * Only later confirmations are moved; the group's first application keeps its key.
 */
const splitByPostingAppliedAround = (groups: Group[], postings: SavedPosting[]): Group[] => {
  const usable = postings.filter((p) => !p.notApplied && p.title.trim() && !isNonTitleRole(p.title));
  if (usable.length === 0) return groups;
  const out: Group[] = [];
  const keyOf = (g: Group) => `${g.companyKey}::${g.role ? roleTokens(g.role).join(" ") : ""}`;
  const taken = new Set(groups.map(keyOf));
  for (const g of groups) {
    const sorted = [...g.messages].sort((a, b) => a.date.localeCompare(b.date));
    const firstAppliedIdx = sorted.findIndex((m) => m.classification?.eventType === "applied");
    let splitIdx = -1;
    let posting: SavedPosting | undefined;
    for (let i = firstAppliedIdx + 1; firstAppliedIdx >= 0 && i < sorted.length; i += 1) {
      const m = sorted[i]!;
      if (m.classification?.eventType !== "applied" || !isWeakRole(m.classification?.role)) continue;
      const at = Date.parse(m.date);
      // A second confirmation close to the first is a re-send of the same application.
      if (at - Date.parse(sorted[firstAppliedIdx]!.date) <= SAME_APPLICATION_DAYS * DAY_MS) continue;
      const match = usable.find(
        (p) =>
          normalizeCompany(p.company) === g.companyKey &&
          Math.abs(postingDateMs(p) - at) <= POSTING_MATCH_DAYS * DAY_MS &&
          (!g.role || roleSimilarity(g.role, p.title) < ROLE_MATCH_THRESHOLD),
      );
      if (match) {
        splitIdx = i;
        posting = match;
        break;
      }
    }
    if (splitIdx < 0 || !posting) {
      out.push(g);
      continue;
    }
    const newGroup: Group = { companyKey: g.companyKey, company: g.company, role: posting.title, messages: sorted.slice(splitIdx) };
    if (taken.has(keyOf(newGroup))) {
      out.push(g);
      continue;
    }
    taken.add(keyOf(newGroup));
    out.push({ ...g, messages: sorted.slice(0, splitIdx) }, newGroup);
  }
  return out;
};

const isWeakRole = (role: string | null | undefined): boolean =>
  !role || isNonTitleRole(role) || isGenericRole(role);

/**
 * A new "thanks for applying" that arrives after an application was rejected, and that names
 * no specific role (or only a generic one like "Software Engineer"), is a new application, not
 * a revival of the rejected one. Split it, and everything after it, into its own group.
 * A later confirmation that repeats the same specific title stays put: that may be a re-send.
 */
const splitReapplications = (groups: Group[]): Group[] => {
  const out: Group[] = [];
  const byKey = new Map<string, Group>();
  const keyOf = (g: Group) => `${g.companyKey}::${g.role ? roleTokens(g.role).join(" ") : ""}`;
  const add = (g: Group) => {
    const existing = byKey.get(keyOf(g));
    if (existing && existing !== g) {
      existing.messages.push(...g.messages);
      return;
    }
    byKey.set(keyOf(g), g);
    out.push(g);
  };
  for (const g of groups) {
    const sorted = [...g.messages].sort((a, b) => a.date.localeCompare(b.date));
    const rejectedIdx = sorted.findIndex((m) => m.classification?.eventType === "rejected");
    const reapplyIdx =
      rejectedIdx < 0
        ? -1
        : sorted.findIndex(
            (m, i) =>
              i > rejectedIdx &&
              m.classification?.eventType === "applied" &&
              m.date > sorted[rejectedIdx]!.date &&
              (isWeakRole(m.classification?.role) ||
                (g.role != null && roleSimilarity(g.role, m.classification!.role!) < ROLE_MATCH_THRESHOLD)),
          );
    if (reapplyIdx < 0) {
      add(g);
      continue;
    }
    const later = sorted.slice(reapplyIdx);
    const laterIds = new Set(later.map((m) => m.id));
    const kept = g.messages.filter((m) => !laterIds.has(m.id));
    const newRole = later[0]!.classification?.role ?? null;
    add({ ...g, messages: kept });
    add({
      companyKey: g.companyKey,
      company: g.company,
      role: newRole && !isNonTitleRole(newRole) ? newRole : null,
      messages: later,
    });
  }
  return out;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** With no upcoming interview, interview activity this recent still counts as an active process. */
const ACTIVE_INTERVIEW_DAYS = 21;
const CLOSED: ApplicationStatus[] = ["rejected", "offer"];

const isActivelyInterviewing = (status: ApplicationStatus, rounds: InterviewRound[], now: number): boolean => {
  const last = rounds[rounds.length - 1];
  if (!last || CLOSED.includes(status)) return false;
  if (last.scheduledAt && !last.cancelled && Date.parse(last.scheduledAt) > now) return true;
  const lastActivity = Math.max(Date.parse(last.lastEmailAt), last.scheduledAt ? Date.parse(last.scheduledAt) : 0);
  return now - lastActivity <= ACTIVE_INTERVIEW_DAYS * DAY_MS;
};

/** Requests with no activity for this long drop off the list. */
export const ACTION_STALE_DAYS = 14;

/**
 * The newest action request, unless it was handled: the candidate replied in the thread or marked it
 * done, a later email with no request of its own moved things along, it went stale, or the application ended.
 */
export const pendingAction = (
  sorted: StoredGmailMessage[],
  status: ApplicationStatus,
  now: number,
): PendingAction | undefined => {
  if (status === "rejected") return undefined;
  let idx = sorted.length - 1;
  while (idx >= 0 && !sorted[idx]!.classification?.action?.needed) idx -= 1;
  if (idx < 0) return undefined;
  const m = sorted[idx]!;
  const action = m.classification!.action!;
  if (!action.type || m.actionRepliedAt || m.actionDismissedAt) return undefined;
  if (sorted.slice(idx + 1).some((later) => later.date > m.date)) return undefined;
  if (now - Date.parse(m.date) > ACTION_STALE_DAYS * DAY_MS) return undefined;
  return {
    emailId: m.id,
    threadId: m.threadId,
    type: action.type,
    summary: action.summary,
    deadline: action.deadline,
    receivedAt: m.date,
    gmailUrl: gmailUrl(m.threadId),
  };
};

/**
 * An application still open (never rejected) that gets a fresh "thanks for applying" much later
 * was applied to again. Show the most recent applied date so the row reflects the current attempt.
 * Confirmations within SAME_APPLICATION_DAYS of the first are treated as re-sends of the same one.
 */
const currentAppliedAt = (sorted: StoredGmailMessage[], firstApplied: StoredGmailMessage | undefined): string => {
  if (!firstApplied) return sorted[0]!.date;
  const applied = sorted.filter((m) => m.classification!.eventType === "applied");
  const latest = applied[applied.length - 1]!;
  const gapMs = Date.parse(latest.date) - Date.parse(firstApplied.date);
  return gapMs > SAME_APPLICATION_DAYS * DAY_MS ? latest.date : firstApplied.date;
};

const toApplication = (
  group: Group,
  now: number,
): Omit<GmailApplication, "trackerJobId" | "trackerStatus" | "trackerTitle" | "suggestedStatus"> => {
  const sorted = [...group.messages].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      EVENT_WEIGHT[a.classification!.eventType] - EVENT_WEIGHT[b.classification!.eventType],
  );
  const firstApplied = sorted.find((m) => m.classification!.eventType === "applied");
  const statusEvents = sorted.filter((m) => m.classification!.eventType !== "other");
  const latest = statusEvents[statusEvents.length - 1];
  const status: ApplicationStatus = latest
    ? EVENT_TO_STATUS[latest.classification!.eventType as Exclude<EmailEventType, "other">]
    : "applied";
  const furthestStage = statusEvents.reduce<GmailApplication["furthestStage"]>((best, m) => {
    const s = EVENT_TO_STATUS[m.classification!.eventType as Exclude<EmailEventType, "other">];
    return s !== "rejected" && STAGE_RANK[s] > STAGE_RANK[best] ? s : best;
  }, "applied");
  const interviewRounds = buildInterviewRounds(sorted.filter((m) => m.classification!.eventType === "interview"));
  const roundByEmail = new Map(interviewRounds.flatMap((r) => r.emailIds.map((id) => [id, r.number] as const)));
  const actionNeeded = pendingAction(sorted, status, now);
  return {
    ...(actionNeeded ? { actionNeeded } : {}),
    key: `${group.companyKey}::${group.role ? roleTokens(group.role).join(" ") : ""}`,
    company: group.company,
    role: group.role,
    appliedAt: currentAppliedAt(sorted, firstApplied),
    appliedAtKnown: Boolean(firstApplied),
    appliedAtSource: firstApplied ? "email" : "estimated",
    status,
    furthestStage,
    interviewRounds,
    activelyInterviewing: isActivelyInterviewing(status, interviewRounds, now),
    lastUpdateAt: sorted[sorted.length - 1]!.date,
    emails: sorted
      .map((m) => ({
        id: m.id,
        subject: m.subject,
        from: m.from,
        date: m.date,
        eventType: m.classification!.eventType,
        gmailUrl: gmailUrl(m.threadId),
        ...(roundByEmail.has(m.id) ? { round: roundByEmail.get(m.id) } : {}),
      }))
      .reverse(),
  };
};

export const STATUS_TO_JOB_STATUS: Record<ApplicationStatus, JobStatus> = {
  applied: "applied",
  assessment: "assessment",
  interviewing: "interviewing",
  rejected: "rejected",
  offer: "offer",
};

const PIPELINE_RANK: Partial<Record<JobStatus, number>> = {
  to_review: 0,
  skip: 0,
  lapsed: 1,
  applied: 1,
  assessment: 2,
  interviewing: 3,
};
const TERMINAL: JobStatus[] = ["rejected", "closed", "offer"];

/** Suggest a tracker change only when the email moves the role forward (or ends it). */
export const suggestTrackerStatus = (
  trackerStatus: JobStatus,
  emailStatus: ApplicationStatus,
): JobStatus | undefined => {
  const suggested = STATUS_TO_JOB_STATUS[emailStatus];
  if (suggested === trackerStatus || TERMINAL.includes(trackerStatus)) return undefined;
  if (suggested === "rejected" || suggested === "offer") return suggested;
  const from = PIPELINE_RANK[trackerStatus] ?? 0;
  const to = PIPELINE_RANK[suggested] ?? 0;
  return to > from ? suggested : undefined;
};

const trackerCompany = (job: JobRecord): string =>
  normalizeCompany(job.extracted.companyDisplayName || job.extracted.company || "");

/** Same company when the shorter normalized name leads the longer one word for word ("pave" ~ "pave finance"). */
export const sameCompany = (a: string, b: string): boolean => {
  if (!a || !b) return false;
  const ca = normalizeCompany(a);
  const cb = normalizeCompany(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;
  const [short, long] = ca.length <= cb.length ? [ca.split(" "), cb.split(" ")] : [cb.split(" "), ca.split(" ")];
  return short.every((token, i) => long[i] === token);
};

const bucketMessages = (bucket: CompanyBucket): StoredGmailMessage[] => [
  ...bucket.unroled,
  ...bucket.roled.flatMap((g) => g.messages),
];

const mergeBucketInto = (target: CompanyBucket, source: CompanyBucket) => {
  target.unroled.push(...source.unroled);
  for (const g of source.roled) {
    const existing = target.roled.find(
      (row) => row.role && g.role && roleSimilarity(row.role, g.role) >= ROLE_MATCH_THRESHOLD,
    );
    if (existing) existing.messages.push(...g.messages);
    else target.roled.push(g);
  }
};

const pickCompanyKey = (a: string, b: string): string => (a.length >= b.length ? a : b);

const bucketPlatformAccounts = (bucket: CompanyBucket): Set<string> => {
  const ids = new Set<string>();
  for (const m of bucketMessages(bucket)) {
    const id = m.platformAccount ?? platformAccountId(m.from);
    if (id) ids.add(id);
  }
  return ids;
};

/**
 * Fold buckets that are the same employer via word-prefix names or the same hiring-platform
 * account (e.g. Evolent + Evolent Health both from evolent@myworkday.com).
 */
const mergeEquivalentCompanies = (byCompany: Map<string, CompanyBucket>) => {
  let changed = true;
  while (changed) {
    changed = false;
    const keys = [...byCompany.keys()];
    for (let i = 0; i < keys.length; i += 1) {
      for (let j = i + 1; j < keys.length; j += 1) {
        const a = keys[i]!;
        const b = keys[j]!;
        if (!byCompany.has(a) || !byCompany.has(b)) continue;
        const accountsA = bucketPlatformAccounts(byCompany.get(a)!);
        const accountsB = bucketPlatformAccounts(byCompany.get(b)!);
        const sharedAccount = [...accountsA].some((id) => accountsB.has(id));
        if (!sharedAccount && !sameCompany(a, b)) continue;
        const keep = pickCompanyKey(a, b);
        const drop = keep === a ? b : a;
        const keepBucket = byCompany.get(keep)!;
        mergeBucketInto(keepBucket, byCompany.get(drop)!);
        keepBucket.company = displayCompanyName(keep, keepBucket.company);
        byCompany.delete(drop);
        changed = true;
      }
    }
  }
};

/** Applied dates further apart than this mean a re-application, not the same one. */
export const SAME_APPLICATION_DAYS = 21;

/** Only a confirmed applied date on both sides can rule a tracker row out. */
export const appliedDatesCompatible = (
  app: Partial<Pick<GmailApplication, "appliedAt" | "appliedAtSource">>,
  job: JobRecord,
): boolean => {
  if (app.appliedAtSource !== "email" || !app.appliedAt) return true;
  const trackerIso = appliedAtIso(job);
  if (!trackerIso) return true;
  return Math.abs(Date.parse(trackerIso) - Date.parse(app.appliedAt)) <= SAME_APPLICATION_DAYS * 86_400_000;
};

export const matchTrackerJob = (
  app: Pick<GmailApplication, "company" | "role"> &
    Partial<Pick<GmailApplication, "key" | "appliedAt" | "appliedAtSource">>,
  jobs: JobRecord[],
): JobRecord | undefined => {
  if (app.key) {
    const linked = jobs.find((j) => j.tracker?.gmailKey === app.key);
    if (linked) return linked;
  }
  const companyKey = normalizeCompany(app.company);
  const candidates = jobs.filter((j) => sameCompany(trackerCompany(j), companyKey) && appliedDatesCompatible(app, j));
  if (candidates.length === 0) return undefined;
  if (!app.role) return candidates.length === 1 ? candidates[0] : undefined;
  let best: { job: JobRecord; score: number } | undefined;
  for (const job of candidates) {
    const score = roleSimilarity(app.role, job.extracted.title ?? "");
    if (
      score >= ROLE_MATCH_THRESHOLD &&
      (!best || score > best.score || (score === best.score && job.updatedAt > best.job.updatedAt))
    ) {
      best = { job, score };
    }
  }
  if (best) return best.job;
  // With one row at the company there's nothing to confuse it with ("Software Engineer, Mirage").
  const only = candidates.length === 1 ? candidates[0]! : undefined;
  return only && looseRoleSimilarity(app.role, only.extracted.title ?? "") >= ROLE_MATCH_THRESHOLD ? only : undefined;
};

/** Without a confirmation email, the tracker's applied date beats guessing from the first (often rejection) email. */
const trackerAppliedAt = (
  app: Pick<GmailApplication, "appliedAtSource" | "lastUpdateAt">,
  job: JobRecord,
): Pick<GmailApplication, "appliedAt" | "appliedAtKnown" | "appliedAtSource"> | undefined => {
  if (app.appliedAtSource !== "estimated") return undefined;
  const iso = appliedAtIso(job);
  if (!iso || Date.parse(iso) > Date.parse(app.lastUpdateAt)) return undefined;
  return { appliedAt: iso, appliedAtKnown: true, appliedAtSource: "tracker" };
};

export const buildApplications = (
  messages: StoredGmailMessage[],
  trackerJobs: JobRecord[],
  now = Date.now(),
  postings: SavedPosting[] = [],
): GmailApplication[] =>
  groupMessages(messages, postings)
    .map((group) => {
      const app = toApplication(group, now);
      const match = matchTrackerJob(app, trackerJobs);
      if (!match) return app;
      return {
        ...app,
        ...trackerAppliedAt(app, match),
        trackerJobId: match.id,
        trackerStatus: match.status,
        trackerTitle: match.extracted.title,
        suggestedStatus: suggestTrackerStatus(match.status, app.status),
      };
    })
    .sort((a, b) => b.lastUpdateAt.localeCompare(a.lastUpdateAt));

export type UpcomingInterview = {
  key: string;
  company: string;
  role: string | null;
  roundNumber: number;
  label: string;
  scheduledAt: string;
  durationMinutes: number | null;
  gmailUrl?: string;
};

/** Invites can be sent weeks ahead, so look further back than the dashboard window. */
export const UPCOMING_LOOKBACK_DAYS = 60;
/** An interview stays listed until it should have ended. */
const DEFAULT_INTERVIEW_MINUTES = 60;

export const upcomingInterviews = (apps: GmailApplication[], now = Date.now()): UpcomingInterview[] =>
  apps
    .filter((app) => !CLOSED.includes(app.status))
    .flatMap((app) =>
      app.interviewRounds
        .filter(
          (r) =>
            r.scheduledAt &&
            !r.cancelled &&
            Date.parse(r.scheduledAt) + (r.durationMinutes ?? DEFAULT_INTERVIEW_MINUTES) * 60_000 > now,
        )
        .map((r) => {
          const lastEmailId = r.emailIds[r.emailIds.length - 1];
          return {
            key: app.key,
            company: app.company,
            role: app.role,
            roundNumber: r.number,
            label: r.label,
            scheduledAt: r.scheduledAt!,
            durationMinutes: r.durationMinutes,
            gmailUrl: app.emails.find((e) => e.id === lastEmailId)?.gmailUrl,
          };
        }),
    )
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

export type ActionItem = PendingAction & { key: string; company: string; role: string | null };

/** Open requests, soonest deadline first, then oldest request first (it has waited longest). */
export const actionItems = (apps: GmailApplication[]): ActionItem[] =>
  apps
    .filter((app) => app.actionNeeded)
    .map((app) => ({ ...app.actionNeeded!, key: app.key, company: app.company, role: app.role }))
    .sort(
      (a, b) =>
        (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.receivedAt.localeCompare(b.receivedAt),
    );

/**
 * Grouping always uses this many days of mail so application keys stay stable when a caller
 * asks for a shorter eligibility window. Truncating messages before grouping can mint a
 * role-less key (`axle::`) that later tools cannot resolve.
 */
export const APPLICATION_IDENTITY_LOOKBACK_DAYS = 120;

/** Keep applications whose apply date or latest activity falls inside `days`. */
export const filterApplicationsByLookback = (
  apps: GmailApplication[],
  days: number,
  now = new Date(),
): GmailApplication[] => {
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
  return apps.filter((app) => app.appliedAt >= since || app.lastUpdateAt >= since);
};

export const companyKeyFromApplicationKey = (key: string): string => {
  const idx = key.indexOf("::");
  return normalizeCompany(idx === -1 ? key : key.slice(0, idx));
};

/** Same-company keys currently listed. Hints only — never a merge or replacement. */
export const relatedApplicationsForKey = (
  claimedKey: string,
  apps: GmailApplication[],
): Array<Pick<GmailApplication, "key" | "company" | "role" | "appliedAt" | "lastUpdateAt" | "status">> => {
  const companyKey = companyKeyFromApplicationKey(claimedKey);
  if (!companyKey) return [];
  return apps
    .filter((app) => app.key !== claimedKey && companyKeyFromApplicationKey(app.key) === companyKey)
    .slice(0, 8)
    .map((app) => ({
      key: app.key,
      company: app.company,
      role: app.role,
      appliedAt: app.appliedAt,
      lastUpdateAt: app.lastUpdateAt,
      status: app.status,
    }));
};

/** Upcoming interviews and open action requests, from one look back over interview-length history. */
export const getInterviewPanel = async (): Promise<{ upcoming: UpcomingInterview[]; actions: ActionItem[] }> => {
  const apps = await getGmailApplications(UPCOMING_LOOKBACK_DAYS);
  return { upcoming: upcomingInterviews(apps), actions: actionItems(apps) };
};

export const getUpcomingInterviews = async (): Promise<UpcomingInterview[]> =>
  (await getInterviewPanel()).upcoming;

/** Saved job descriptions, used only to tell apart untitled confirmations. Never fails the page. */
const loadSavedPostings = async (): Promise<SavedPosting[]> => {
  try {
    const { jobProspectsRepository } = await import("./jdRecovery/jobProspects.repository.js");
    return (await jobProspectsRepository.findAll()).map((p) => ({
      company: p.company,
      title: p.title,
      appliedAt: p.appliedAt,
      createdAt: p.createdAt,
      notApplied: p.notApplied,
    }));
  } catch {
    return [];
  }
};

export const getGmailApplications = async (days: number): Promise<GmailApplication[]> => {
  const identitySince = new Date(Date.now() - APPLICATION_IDENTITY_LOOKBACK_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [messages, jobs, postings] = await Promise.all([
    gmailMessagesRepository.listApplicationMessagesSince(identitySince),
    jobsRepository.findAll(),
    loadSavedPostings(),
  ]);
  return filterApplicationsByLookback(buildApplications(messages, jobs, Date.now(), postings), days);
};

const TRACKER_ONLY_STATUS: Partial<Record<JobStatus, ApplicationStatus>> = {
  applied: "applied",
  lapsed: "applied",
  closed: "applied",
  assessment: "assessment",
  interviewing: "interviewing",
  offer: "offer",
  rejected: "rejected",
};
/** A role-less email near the tracker date may be this application; leave it to the email flow. */
const TRACKER_ONLY_ROLELESS_DAYS = 21;

/**
 * Applications you sent that never produced an email (some ATSs send no confirmation).
 * Dashboard display only: callers that match prospects, auto-add or auto-lapse tracker rows
 * keep using the email-built list, so these rows can't feed back into the tracker.
 * Keyed like an email group would be, so a later confirmation takes the row over.
 */
export const trackerOnlyApplications = (
  emailApps: GmailApplication[],
  jobs: JobRecord[],
  days: number,
  now = Date.now(),
): GmailApplication[] => {
  const since = new Date(now - days * 24 * 60 * 60 * 1000).toISOString();
  const linked = new Set(emailApps.map((a) => a.trackerJobId).filter(Boolean));
  const keys = new Set(emailApps.map((a) => a.key));
  const out: GmailApplication[] = [];
  for (const job of jobs) {
    const status = TRACKER_ONLY_STATUS[job.status];
    if (!status || linked.has(job.id)) continue;
    if (job.tracker?.gmailKey && keys.has(job.tracker.gmailKey)) continue;
    const appliedAt = appliedAtIso(job);
    if (!appliedAt || appliedAt < since) continue;
    const company = job.extracted.companyDisplayName || job.extracted.company || "";
    const companyKey = trackerCompany(job);
    if (!companyKey) continue;
    const title = job.extracted.title?.trim() || null;
    const shadowed = emailApps.some((a) => {
      if (!sameCompany(a.company, companyKey)) return false;
      if (!a.role || !title) {
        return Math.abs(Date.parse(a.appliedAt) - Date.parse(appliedAt)) <= TRACKER_ONLY_ROLELESS_DAYS * 86_400_000;
      }
      return looseRoleSimilarity(a.role, title) >= ROLE_MATCH_THRESHOLD;
    });
    if (shadowed) continue;
    const key = `${companyKey}::${title ? roleTokens(title).join(" ") : ""}`;
    if (keys.has(key)) continue;
    keys.add(key);
    const total = job.effectiveScore?.total ?? job.score?.total;
    out.push({
      key,
      company,
      role: title,
      appliedAt,
      appliedAtKnown: true,
      appliedAtSource: "tracker",
      status,
      furthestStage: status === "rejected" ? "applied" : status,
      interviewRounds: [],
      activelyInterviewing: false,
      lastUpdateAt: job.updatedAt && job.updatedAt > appliedAt ? job.updatedAt : appliedAt,
      emails: [],
      trackerJobId: job.id,
      trackerStatus: job.status,
      trackerTitle: title ?? undefined,
      noEmail: true,
      ...(typeof total === "number"
        ? {
            trackerFit: {
              total,
              recommendation: job.effectiveScore?.recommendation ?? job.recommendation,
              recommendedResume: job.recommendedResume,
            },
          }
        : {}),
    });
  }
  return out;
};

/** Dashboard list: email-built applications plus tracker rows no email has matched. */
export const getDashboardApplications = async (
  days: number,
): Promise<{ emailApps: GmailApplication[]; trackerOnly: GmailApplication[] }> => {
  const [emailApps, jobs] = await Promise.all([getGmailApplications(days), jobsRepository.findAll()]);
  return { emailApps, trackerOnly: trackerOnlyApplications(emailApps, jobs, days) };
};
