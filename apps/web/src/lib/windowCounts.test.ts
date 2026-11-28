import { describe, expect, it } from "vitest";
import type { GmailApplication } from "../types/gmail";
import { windowCounts } from "./windowCounts";

const NOW = Date.parse("2026-11-28T12:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const app = (over: Partial<GmailApplication>): GmailApplication =>
  ({
    key: Math.random().toString(),
    company: "X",
    role: null,
    appliedAt: daysAgo(3),
    status: "applied",
    furthestStage: "applied",
    interviewRounds: [],
    lastUpdateAt: daysAgo(3),
    emails: [],
    ...over,
  }) as unknown as GmailApplication;

describe("windowCounts", () => {
  it("counts rejections only within the applied cohort, with all rejections received as a side number", () => {
    const apps = [
      app({ appliedAt: daysAgo(2) }),
      app({ appliedAt: daysAgo(4), status: "rejected", emails: [{ eventType: "rejected", date: daysAgo(1) }] as never }),
      // Applied long ago, rejected this week: not in the cohort, but a rejection received.
      app({ appliedAt: daysAgo(40), status: "rejected", lastUpdateAt: daysAgo(2), emails: [{ eventType: "rejected", date: daysAgo(2) }] as never }),
      // Applied long ago, still open, recent activity: not in the cohort.
      app({ appliedAt: daysAgo(40), lastUpdateAt: daysAgo(1) }),
    ];
    const { counts, rejectionsReceived } = windowCounts(apps, 7, NOW);
    expect(counts.applied).toBe(2);
    expect(counts.rejected).toBe(1);
    expect(rejectionsReceived).toBe(2);
  });
});
