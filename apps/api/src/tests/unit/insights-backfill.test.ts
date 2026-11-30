import { describe, expect, it } from "vitest";
import { employerHintsFromText, shareCompanyHeadcounts, type InsightRow } from "../../services/insights/dataset.js";
import { channelFromSenders, featureByKey } from "../../services/insights/features.js";
import { rankInsights, type PatternRow } from "../../services/insights/analyze.js";

const row = (company: string, extracted: Record<string, unknown> | undefined): InsightRow =>
  ({ id: company, company, role: null, appliedAt: null, outcome: "negative", outcomeReason: "", source: "gmail", fit: 70, addedFromGmail: false, applyEvidence: "confirmed", extracted }) as unknown as InsightRow;

describe("insights backfill", () => {
  it("reads the hiring system from the application email senders", () => {
    expect(channelFromSenders(["Acme Hiring Team <no-reply@ashbyhq.com>"])).toBe("Ashby");
    expect(channelFromSenders(["no-reply@us.greenhouse-mail.io"])).toBe("Greenhouse");
    expect(channelFromSenders(["jobs-noreply@linkedin.com"])).toBe("LinkedIn");
    expect(channelFromSenders(["Jane <jane@acme.com>"])).toBeUndefined();
  });

  it("uses the sender channel only when no posting URL is stored", () => {
    const channel = featureByKey.get("channel")!;
    expect(channel.values({ fit: 70, channelHint: "Ashby" })).toEqual(["Ashby"]);
    expect(channel.values({ fit: 70, channelHint: "Ashby", postingUrl: "https://boards.greenhouse.io/x/1" })).toEqual(["Greenhouse"]);
  });

  it("keeps headcount and startup-stage language from the posting text", () => {
    expect(employerHintsFromText("Company size\n51-200 employees\nSeries A")).toEqual({ companyEmployeeCount: 51, startupStageHint: true });
    expect(employerHintsFromText("We are a founding engineer team of five")).toEqual({ startupStageHint: true });
    expect(employerHintsFromText("Great benefits")).toEqual({});
    const employer = featureByKey.get("employer")!;
    expect(employer.values({ fit: 70, extracted: { company: "Acme" } as any, startupStageHint: true })).toEqual(["Startup / small team"]);
  });

  it("shares a known headcount across the same company's applications", () => {
    const rows = shareCompanyHeadcounts([row("Northwind", { company: "Northwind", companyEmployeeCount: 170 }), row("Northwind", { company: "Northwind" }), row("Other", { company: "Other" })]);
    expect(rows[1]!.extracted!.companyEmployeeCount).toBe(170);
    expect(rows[2]!.extracted!.companyEmployeeCount).toBeUndefined();
  });

  it("does not rank 'Unknown' coverage buckets as something to act on", () => {
    const p: PatternRow = { feature: "employer", featureLabel: "Employer scale", bucket: "Unknown", scorable: true, k: 5, n: 457, rate: { rate: 0.011, lo: 0, hi: 0 }, restK: 4, restN: 55, restRate: 0.07, diffPp: -6, p: 0.01, q: 0.1, verdict: "no_signal", unknownN: 0 };
    expect(rankInsights([p], [])).toEqual([]);
  });
});
