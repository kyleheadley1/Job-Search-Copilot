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
