import { describe, expect, it } from "vitest";
import { trackerOnlyApplications, type GmailApplication } from "../../services/gmail/gmailApplications.js";

const NOW = Date.parse("2026-11-29T00:00:00Z");
const job = (over: Record<string, unknown> = {}) =>
  ({
    id: "job-tandem",
    status: "applied",
    extracted: { company: "Tandem", title: "Forward Deployed Engineer" },
    score: { total: 78 },
    recommendation: "apply",
    recommendedResume: "FDE",
    tracker: { appliedAt: "2026-11-28" },
    statusHistory: [],
    updatedAt: "2026-11-28T23:00:00.000Z",
    ...over,
  }) as any;
const emailApp = (over: Partial<GmailApplication>): GmailApplication => ({
  key: "x::y",
  company: "X",
  role: "Y",
  appliedAt: "2026-11-20T00:00:00.000Z",
  appliedAtKnown: true,
  appliedAtSource: "email",
  status: "applied",
  furthestStage: "applied",
  interviewRounds: [],
  activelyInterviewing: false,
  lastUpdateAt: "2026-11-20T00:00:00.000Z",
  emails: [],
  ...over,
});

describe("tracker-only dashboard rows", () => {
  it("shows an applied tracker row that no email matched, with its tracker score", () => {
    const [row] = trackerOnlyApplications([], [job()], 30, NOW);
    expect(row).toMatchObject({
      company: "Tandem",
      role: "Forward Deployed Engineer",
      status: "applied",
      appliedAtSource: "tracker",
      noEmail: true,
      trackerJobId: "job-tandem",
      trackerFit: { total: 78, recommendedResume: "FDE" },
    });
    expect(row!.key.startsWith("tandem::")).toBe(true);
  });

  it("skips rows an email application already covers", () => {
    const linked = emailApp({ company: "Tandem", role: "Forward Deployed Engineer", trackerJobId: "job-tandem" });
    expect(trackerOnlyApplications([linked], [job()], 30, NOW)).toEqual([]);
    const similar = emailApp({ company: "Tandem", role: "Forward Deployed Engineer (NYC)" });
    expect(trackerOnlyApplications([similar], [job()], 30, NOW)).toEqual([]);
    const roleless = emailApp({ company: "Tandem", role: null, appliedAt: "2026-11-27T00:00:00.000Z" });
    expect(trackerOnlyApplications([roleless], [job()], 30, NOW)).toEqual([]);
  });

  it("keeps a different role at the same company", () => {
    const other = emailApp({ company: "Tandem", role: "Account Executive" });
    expect(trackerOnlyApplications([other], [job()], 30, NOW)).toHaveLength(1);
  });

  it("ignores unapplied, skipped and out-of-window rows", () => {
    expect(trackerOnlyApplications([], [job({ status: "to_review" })], 30, NOW)).toEqual([]);
    expect(trackerOnlyApplications([], [job({ status: "skip" })], 30, NOW)).toEqual([]);
    expect(trackerOnlyApplications([], [job({ tracker: { appliedAt: "2026-09-01" } })], 30, NOW)).toEqual([]);
    expect(trackerOnlyApplications([], [job({ tracker: {} })], 30, NOW)).toEqual([]);
  });
});
