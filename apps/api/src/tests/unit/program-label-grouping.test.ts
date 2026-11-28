import { describe, expect, it } from "vitest";
import { buildApplications, isProgramLabelRole } from "../../services/gmail/gmailApplications.js";
import type { EmailEventType } from "../../services/gmail/gmailClassifier.js";
import type { StoredGmailMessage } from "../../services/gmail/gmailMessages.repository.js";

let seq = 0;
const msg = (
  company: string,
  role: string | null,
  eventType: EmailEventType,
  date: string,
  threadId?: string,
): StoredGmailMessage => {
  seq += 1;
  return {
    id: `pm${seq}`,
    threadId: threadId ?? `pt${seq}`,
    date,
    from: "jobs@example.com",
    subject: `${eventType} ${company} ${role ?? ""}`.trim(),
    prefilterPassed: true,
    prefilterReason: "application_phrase",
    classification: { isApplicationEmail: true, company, role, eventType, confidence: 0.9 },
    llmSucceeded: true,
    processedAt: date,
  } as StoredGmailMessage;
};

describe("program intake labels", () => {
  it("recognizes cohort and batch labels but not real titles", () => {
    for (const label of ["Cohort 3", "2027 Cohort", "Summer 2026 Batch", "cohort", "Class of 2027"]) {
      expect(isProgramLabelRole(label)).toBe(true);
    }
    for (const title of ["Claude Corps Fellowship", "Software Engineer", "Class Scheduling Engineer"]) {
      expect(isProgramLabelRole(title)).toBe(false);
    }
  });

  it("keeps a fellowship's cohort email and untitled rejection on one application", () => {
    const apps = buildApplications(
      [
        msg("Claude Corps", "Claude Corps Fellowship", "applied", "2026-10-28T10:00:00.000Z"),
        msg("Claude Corps", "Claude Corps Fellowship", "interview", "2026-11-12T10:00:00.000Z"),
        msg("Claude Corps", "Cohort 3", "other", "2026-11-17T10:00:00.000Z"),
        msg("Claude Corps", null, "rejected", "2026-11-20T10:00:00.000Z"),
      ],
      [],
      Date.parse("2026-11-21T12:00:00.000Z"),
    );
    expect(apps).toHaveLength(1);
    expect(apps[0]!.key).toBe("claude corps::claude corps fellowship");
    expect(apps[0]!.status).toBe("rejected");
  });

  it("attaches untitled mail to the one titled application in the same thread", () => {
    const apps = buildApplications(
      [
        msg("Acme", "Backend Engineer", "interview", "2026-11-01T10:00:00.000Z", "thread-a"),
        msg("Acme", "Data Analyst", "applied", "2026-11-02T10:00:00.000Z", "thread-b"),
        msg("Acme", null, "rejected", "2026-11-10T10:00:00.000Z", "thread-a"),
      ],
      [],
      Date.parse("2026-11-21T12:00:00.000Z"),
    );
    expect(apps).toHaveLength(2);
    expect(apps.find((a) => a.role === "Backend Engineer")!.status).toBe("rejected");
    expect(apps.find((a) => a.role === "Data Analyst")!.status).toBe("applied");
  });
});

describe("re-application after a rejection", () => {
  it("starts a new application when an untitled confirmation arrives after a rejection", () => {
    const apps = buildApplications(
      [
        msg("GitHub", "Software Engineer I, Secret Scanning", "applied", "2026-08-21T10:00:00.000Z", "g1"),
        msg("GitHub", null, "rejected", "2026-10-08T10:00:00.000Z", "g2"),
        msg("GitHub", null, "applied", "2026-11-28T10:00:00.000Z", "g3"),
      ],
      [],
      Date.parse("2026-11-29T12:00:00.000Z"),
    );
    expect(apps).toHaveLength(2);
    const old = apps.find((a) => a.role === "Software Engineer I, Secret Scanning")!;
    expect(old.status).toBe("rejected");
    const fresh = apps.find((a) => a !== old)!;
    expect(fresh.status).toBe("applied");
    expect(fresh.appliedAt).toBe("2026-11-28T10:00:00.000Z");
  });

  it("splits a generic-titled confirmation after a rejection too", () => {
    const apps = buildApplications(
      [
        msg("GitHub", "Software Engineer I, Secret Scanning", "applied", "2026-08-21T10:00:00.000Z", "g1"),
        msg("GitHub", "Software Engineer I, Secret Scanning", "rejected", "2026-10-08T10:00:00.000Z", "g2"),
        msg("GitHub", "Software Engineer", "applied", "2026-11-28T10:00:00.000Z", "g3"),
      ],
      [],
      Date.parse("2026-11-29T12:00:00.000Z"),
    );
    expect(apps).toHaveLength(2);
    expect(apps.find((a) => a.role === "Software Engineer I, Secret Scanning")!.status).toBe("rejected");
  });

  it("keeps one application when nothing new was applied to after the rejection", () => {
    const apps = buildApplications(
      [
        msg("Acme", "Backend Engineer", "applied", "2026-08-21T10:00:00.000Z"),
        msg("Acme", null, "rejected", "2026-10-08T10:00:00.000Z"),
        msg("Acme", null, "other", "2026-10-09T10:00:00.000Z"),
      ],
      [],
      Date.parse("2026-11-29T12:00:00.000Z"),
    );
    expect(apps).toHaveLength(1);
    expect(apps[0]!.status).toBe("rejected");
  });
});

describe("re-application while the first one is still open", () => {
  it("shows the most recent applied date when a new confirmation comes weeks later", () => {
    const apps = buildApplications(
      [
        msg("Mercury", null, "applied", "2026-09-20T10:00:00.000Z", "m1"),
        msg("Mercury", null, "applied", "2026-11-28T10:00:00.000Z", "m2"),
      ],
      [],
      Date.parse("2026-11-29T12:00:00.000Z"),
    );
    expect(apps).toHaveLength(1);
    expect(apps[0]!.appliedAt).toBe("2026-11-28T10:00:00.000Z");
  });

  it("keeps the first date when a second confirmation is just a re-send days later", () => {
    const apps = buildApplications(
      [
        msg("Acme", "Backend Engineer", "applied", "2026-11-01T10:00:00.000Z", "a1"),
        msg("Acme", "Backend Engineer", "applied", "2026-11-03T10:00:00.000Z", "a2"),
      ],
      [],
      Date.parse("2026-11-29T12:00:00.000Z"),
    );
    expect(apps[0]!.appliedAt).toBe("2026-11-01T10:00:00.000Z");
  });
});

describe("untitled confirmations matched to a saved posting", () => {
  const NOW = Date.parse("2026-11-29T12:00:00.000Z");
  const posting = { company: "Mercury", title: "Software Engineer - AI Experiences", appliedAt: "2026-11-28", createdAt: "2026-11-28T21:30:00.000Z" };

  it("splits a later untitled confirmation into its own row under the saved posting's title", () => {
    const apps = buildApplications(
      [
        msg("Mercury", null, "applied", "2026-09-20T18:00:00.000Z", "m1"),
        msg("Mercury", null, "applied", "2026-11-28T21:00:00.000Z", "m2"),
      ],
      [],
      NOW,
      [posting],
    );
    expect(apps).toHaveLength(2);
    const fresh = apps.find((a) => a.role === "Software Engineer - AI Experiences")!;
    expect(fresh.appliedAt).toBe("2026-11-28T21:00:00.000Z");
    const old = apps.find((a) => a !== fresh)!;
    expect(old.appliedAt).toBe("2026-09-20T18:00:00.000Z");
    expect(old.key).toBe("mercury::");
  });

  it("does not split when there is no saved posting near the later confirmation", () => {
    const apps = buildApplications(
      [
        msg("Mercury", null, "applied", "2026-09-20T18:00:00.000Z", "m1"),
        msg("Mercury", null, "applied", "2026-11-28T21:00:00.000Z", "m2"),
      ],
      [],
      NOW,
      [{ ...posting, appliedAt: "2026-10-15", createdAt: "2026-10-15T10:00:00.000Z" }],
    );
    expect(apps).toHaveLength(1);
  });

  it("does not split a re-sent confirmation a day after the first", () => {
    const apps = buildApplications(
      [
        msg("Mercury", null, "applied", "2026-11-27T18:00:00.000Z", "m1"),
        msg("Mercury", null, "applied", "2026-11-28T21:00:00.000Z", "m2"),
      ],
      [],
      NOW,
      [posting],
    );
    expect(apps).toHaveLength(1);
  });

  it("does not split when the saved posting has the same title as the existing row", () => {
    const apps = buildApplications(
      [
        msg("Acme", "Backend Engineer", "applied", "2026-09-20T18:00:00.000Z", "a1"),
        msg("Acme", null, "applied", "2026-11-28T21:00:00.000Z", "a2"),
      ],
      [],
      NOW,
      [{ company: "Acme", title: "Backend Engineer", appliedAt: "2026-11-28", createdAt: "2026-11-28T21:30:00.000Z" }],
    );
    expect(apps).toHaveLength(1);
  });
});
