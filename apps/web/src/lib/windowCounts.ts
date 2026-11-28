import type { ApplicationStatus, GmailApplication } from "../types/gmail";

const DAY_MS = 86_400_000;

export const reachedInterview = (app: GmailApplication): boolean =>
  (app.interviewRounds?.length ?? 0) > 0 || app.furthestStage === "interviewing" || app.furthestStage === "offer";

/** When the rejection arrived: the newest rejection email, or the last update if none is tagged. */
const rejectedAt = (app: GmailApplication): number => {
  const dates = (app.emails ?? []).filter((e) => e.eventType === "rejected").map((e) => Date.parse(e.date));
  return dates.length > 0 ? Math.max(...dates) : Date.parse(app.lastUpdateAt);
};

export type WindowCounts = {
  /** Cohort counts: only applications submitted inside the window. */
  counts: Record<ApplicationStatus, number>;
  /** Every rejection that arrived inside the window, including for older applications. */
  rejectionsReceived: number;
};

/**
 * Stat cards for a time window. Applied is the cohort of applications submitted in the window,
 * and every other card counts outcomes within that same cohort, so a rejection for an application
 * from a busier earlier stretch doesn't make this window look worse than it is.
 */
export const windowCounts = (apps: GmailApplication[], windowDays: number, now = Date.now()): WindowCounts => {
  const since = now - windowDays * DAY_MS;
  const cohort = apps.filter((a) => Date.parse(a.appliedAt) >= since);
  return {
    counts: {
      applied: cohort.length,
      assessment: cohort.filter((a) => a.status === "assessment").length,
      interviewing: cohort.filter(reachedInterview).length,
      rejected: cohort.filter((a) => a.status === "rejected").length,
      offer: cohort.filter((a) => a.status === "offer").length,
    },
    rejectionsReceived: apps.filter((a) => a.status === "rejected" && rejectedAt(a) >= since).length,
  };
};
