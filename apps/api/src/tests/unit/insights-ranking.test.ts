import { describe, expect, it } from "vitest";
import {
  analyzeInsights,
  comparePatterns,
  evidenceFromP,
  hasKnownSpeed,
  isFastRejection,
  rankInsights,
  type PatternRow,
} from "../../services/insights/analyze.js";
import { rejectionDelayDays, type InsightRow } from "../../services/insights/dataset.js";
import { buildSummaryPrompt } from "../../services/insights/insights.js";
import { toInsightsView } from "../../mcp/views.js";
import type { Feature } from "../../services/insights/features.js";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const flag: Feature = {
  key: "languageGap",
  label: "Required language you don't list",
  scorable: true,
  values: (s) => [(s as InsightRow & { flag?: boolean }).flag ? "Yes" : "No"],
};

const row = (i: number, o: { positive?: boolean; flagged?: boolean; rejectedAfterDays?: number; silent?: boolean }): InsightRow =>
  ({
    id: `r${i}`,
    company: `Co ${i}`,
    role: null,
    appliedAt: daysAgo(60),
    outcome: o.positive ? "positive" : "negative",
    outcomeReason: o.positive ? "Gmail: a call or interview was booked" : o.silent ? "No human contact 30+ days after applying" : "Rejected without an interview",
    source: "gmail",
    fit: 70,
    addedFromGmail: false,
    applyEvidence: "confirmed",
    ...(o.rejectedAfterDays != null ? { rejectedAfterDays: o.rejectedAfterDays } : {}),
    flag: o.flagged,
    rules: { coreLanguageGap: o.flagged ? ["Python"] : [] },
  }) as unknown as InsightRow;

const pattern = (over: Partial<PatternRow>): PatternRow => ({
  feature: "x",
  featureLabel: "X",
  bucket: "Yes",
  scorable: true,
  k: 0,
  n: 10,
  rate: { rate: 0, lo: 0, hi: 0 },
  restK: 0,
  restN: 100,
  restRate: 0,
  diffPp: 0,
  p: 1,
  q: 1,
  verdict: "no_signal",
  unknownN: 0,
  ...over,
});

describe("rejection speed", () => {
  it("measures days from applying to the first rejection email", () => {
    const emails = [
      { date: "2026-11-05T10:00:00.000Z", eventType: "rejected" },
      { date: "2026-11-02T10:00:00.000Z", eventType: "rejected" },
      { date: "2026-11-01T11:00:00.000Z", eventType: "applied" },
    ];
    expect(rejectionDelayDays("2026-11-01T10:00:00.000Z", emails)).toBe(1);
    expect(rejectionDelayDays(null, emails)).toBeUndefined();
    expect(rejectionDelayDays("2026-11-01T10:00:00.000Z", [])).toBeUndefined();
  });

  it("knows speed for callbacks, silence and dated rejections, not undated ones or inferred applies", () => {
    expect(hasKnownSpeed(row(1, { positive: true }))).toBe(true);
    expect(hasKnownSpeed(row(2, { silent: true }))).toBe(true);
    expect(hasKnownSpeed(row(3, { rejectedAfterDays: 1 }))).toBe(true);
    expect(hasKnownSpeed(row(4, {}))).toBe(false);
    expect(hasKnownSpeed({ ...row(5, { rejectedAfterDays: 1 }), applyEvidence: "inferred" })).toBe(false);
    expect(isFastRejection(row(6, { rejectedAfterDays: 2 }))).toBe(true);
    expect(isFastRejection(row(7, { rejectedAfterDays: 9 }))).toBe(false);
  });

  it("finds a trait that gets rejected fast far more often, with plenty of data even with no callbacks", () => {
    const rows = [
      ...Array.from({ length: 40 }, (_, i) => row(i, { flagged: true, rejectedAfterDays: i < 28 ? 1 : 12 })),
      ...Array.from({ length: 120 }, (_, i) => row(100 + i, { flagged: false, rejectedAfterDays: i < 18 ? 1 : 15 })),
    ];
    const fast = comparePatterns(rows, [flag], { include: hasKnownSpeed, isHit: isFastRejection });
    const yes = fast.find((p) => p.bucket === "Yes")!;
    expect(yes.k).toBe(28);
    expect(yes.p).toBeLessThan(0.001);
  });
});

describe("value x evidence ranking", () => {
  it("evidence grows as chance gets less likely", () => {
    expect(evidenceFromP(1)).toBe(0);
    expect(evidenceFromP(0.1)).toBeCloseTo(0.5);
    expect(evidenceFromP(0.01)).toBeCloseTo(1);
  });

  it("ranks a well-sampled moderate gap above a dramatic gap with almost no data", () => {
    // 0 of 50 when ~0.9 expected: dramatic-looking, but chance explains it.
    const thin = pattern({ feature: "degree", featureLabel: "Degree requirement", bucket: "Required", k: 0, n: 50, restK: 10, restN: 500, restRate: 0.02, p: 0.25 });
    // 28 fast rejections of 40 vs 15% elsewhere: plenty of data.
    const solid = pattern({ feature: "languageGap", featureLabel: "Required language you don't list", k: 28, n: 40, rate: { rate: 0.7, lo: 0.5, hi: 0.8 }, restK: 18, restN: 120, restRate: 0.15, p: 1e-9 });
    const ranked = rankInsights([thin], [solid]);
    expect(ranked[0]!.feature).toBe("languageGap");
    expect(ranked[0]!.outcome).toBe("fast_rejection");
    expect(ranked[0]!.evidenceWord).toBe("strong");
    expect(ranked.find((r) => r.feature === "degree")).toBeDefined();
    expect(ranked.find((r) => r.feature === "degree")!.evidenceWord).toBe("weak");
    expect(ranked[0]!.line).toContain("expected");
  });

  it("drops traits chance fully explains (0 of 50 with ~1 expected) and the 'No' side of yes/no traits", () => {
    const degree = pattern({ bucket: "Required", k: 0, n: 50, restRate: 0.02, p: 0.6 });
    expect(rankInsights([degree], [])).toEqual([]);
    const noise = pattern({ bucket: "Remote", p: 0.95 });
    const no = pattern({ bucket: "No", p: 0.001, k: 5, n: 20, rate: { rate: 0.25, lo: 0, hi: 1 }, restRate: 0.05 });
    expect(rankInsights([noise, no], [])).toEqual([]);
  });

  it("flows into the analysis, the MCP view and the summary prompt", () => {
    const rows = [
      ...Array.from({ length: 40 }, (_, i) => row(i, { flagged: true, rejectedAfterDays: i < 28 ? 1 : 12 })),
      ...Array.from({ length: 120 }, (_, i) => row(100 + i, { flagged: false, positive: i < 6, rejectedAfterDays: i < 18 ? 1 : 15 })),
    ];
    const a = analyzeInsights(rows, new Date(NOW));
    expect(a.fastRejection.n).toBe(160);
    expect(a.ranked.length).toBeGreaterThan(0);
    const view = toInsightsView({ ...a, id: "x", trigger: "manual", quietGoodFits: [] } as any);
    expect(view.run!.ranked.length).toBe(a.ranked.length);
    expect(view.run!.patterns.length).toBeGreaterThan(0);
    const prompt = buildSummaryPrompt(a);
    expect(prompt.startsWith("Ranked insights")).toBe(true);
  });

  it("an older stored run without ranking still renders", () => {
    const old = analyzeInsights([row(1, { positive: true })], new Date(NOW)) as any;
    delete old.ranked;
    delete old.fastRejection;
    const view = toInsightsView({ ...old, id: "x", trigger: "manual", quietGoodFits: [] });
    expect(view.run!.ranked).toEqual([]);
    expect(view.run!.fastRejection).toBeNull();
  });
});

describe("same-month comparison", () => {
  const dated = (i: number, month: string, o: { flagged?: boolean; rejectedAfterDays?: number; silent?: boolean }) =>
    ({ ...row(i, o), appliedAt: `${month}-15T12:00:00.000Z` }) as InsightRow;

  it("does not rank a trait that only tracks when you applied", () => {
    // Older months: flagged (old resume) rows, and nobody gets fast rejections then (older email data).
    // Newer months: no flagged rows, fast rejections common.
    const rows = [
      ...Array.from({ length: 120 }, (_, i) => dated(i, "2026-03", { flagged: true, silent: true })),
      ...Array.from({ length: 30 }, (_, i) => dated(200 + i, "2026-03", { flagged: false, silent: true })),
      ...Array.from({ length: 120 }, (_, i) => dated(400 + i, "2026-10", { flagged: false, rejectedAfterDays: i < 12 ? 1 : 20 })),
    ];
    const fast = comparePatterns(rows, [flag], { include: hasKnownSpeed, isHit: isFastRejection });
    const yes = fast.find((p) => p.bucket === "Yes")!;
    expect(yes.p).toBeLessThan(0.05); // the plain comparison is fooled
    expect(yes.expectedSameMonth).toBe(0); // same-month: nothing was expected in March
    expect(rankInsights([], fast).find((r) => r.feature === "languageGap" && r.bucket === "Yes")).toBeUndefined();
  });

  it("still ranks a real effect inside the same months", () => {
    const rows = [
      ...Array.from({ length: 40 }, (_, i) => dated(i, "2026-10", { flagged: true, rejectedAfterDays: i < 20 ? 1 : 20 })),
      ...Array.from({ length: 120 }, (_, i) => dated(100 + i, "2026-10", { flagged: false, rejectedAfterDays: i < 6 ? 1 : 20 })),
    ];
    const fast = comparePatterns(rows, [flag], { include: hasKnownSpeed, isHit: isFastRejection });
    const top = rankInsights([], fast)[0]!;
    expect(top.bucket).toBe("Yes");
    expect(top.evidenceWord).toBe("strong");
  });
});
