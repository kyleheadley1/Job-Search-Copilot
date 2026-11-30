import { describe, expect, it, vi } from "vitest";
import {
  applyCompanySizes,
  companiesNeedingLookup,
  parseHeadcountFromResults,
  runCompanySizeBackfill,
  type BackfillDeps,
  type CompanySize,
} from "../../services/insights/companySize.js";
import type { InsightRow } from "../../services/insights/dataset.js";

const row = (company: string, over: Record<string, unknown> = {}): InsightRow =>
  ({ id: company, company, role: null, appliedAt: null, outcome: "negative", outcomeReason: "", source: "gmail", fit: 70, addedFromGmail: false, applyEvidence: "confirmed", extracted: { company }, ...over }) as unknown as InsightRow;

describe("parsing headcount from search results", () => {
  it("reads LinkedIn company size and prefers LinkedIn over other pages", () => {
    const hit = parseHeadcountFromResults("Northwind", [
      { title: "Northwind raises $125M - TechCrunch", link: "https://techcrunch.com/x", snippet: "now 170 employees" },
      { title: "Northwind | LinkedIn", link: "https://www.linkedin.com/company/northwind-ai", snippet: "Company size: 51-200 employees. Headquarters: New York" },
    ]);
    expect(hit).toMatchObject({ employeeCount: 51, sourceUrl: "https://www.linkedin.com/company/northwind-ai" });
  });

  it("reads Crunchbase 'Number of Employees'", () => {
    const hit = parseHeadcountFromResults("Tandem", [{ title: "Tandem - Crunchbase Company Profile", link: "https://www.crunchbase.com/organization/tandem", snippet: "Number of Employees 11-50" }]);
    expect(hit.employeeCount).toBe(11);
  });

  it("ignores results about a different company", () => {
    const hit = parseHeadcountFromResults("Brightline", [{ title: "Acme Corp | LinkedIn", link: "https://linkedin.com/company/acme", snippet: "Company size: 10,001+ employees" }]);
    expect(hit).toEqual({});
  });
});

describe("company size backfill", () => {
  const rows = [
    row("Tandem"),
    row("Tandem"),
    row("Northwind", { extracted: { company: "Northwind", companyEmployeeCount: 170 } }),
    row("Microsoft"),
    row("Seedco", { startupStageHint: true }),
    row("Fresh", { outcome: "too_early" }),
    row("Brightline"),
  ];

  it("only looks up unknown, uncached, non-brand companies once each", () => {
    const needed = companiesNeedingLookup(rows, new Set(["brightline"]));
    expect(needed.map((c) => c.name)).toEqual(["Tandem"]);
  });

  const deps = (over: Partial<BackfillDeps> = {}): BackfillDeps => ({
    loadRows: async () => rows,
    loadCache: async () => new Map(),
    saveSize: vi.fn(async () => {}),
    search: vi.fn(async () => [{ title: "Tandem | LinkedIn", link: "https://linkedin.com/company/tandem", snippet: "Company size: 51-200 employees" }]),
    serperConfigured: () => true,
    serperUsage: async () => ({ queries: 100, cap: 1250 }),
    recordQueries: vi.fn(async () => {}),
    recordedQueries: async () => 0,
    ...over,
  });

  it("dry run reports the plan and searches nothing", async () => {
    const d = deps();
    const plan = await runCompanySizeBackfill({}, d);
    expect(plan).toMatchObject({ dryRun: true, companiesUnknown: 2, willSearch: 2, maxCostUsd: 0 });
    expect(d.search).not.toHaveBeenCalled();
  });

  it("never searches past the dollar cap or the remaining Serper credits", async () => {
    const capped = await runCompanySizeBackfill({ capUsd: 0.01 }, deps({ serperUsage: async () => ({ queries: 1249, cap: 1250 }) }));
    expect(capped.willSearch).toBe(1);
  });

  it("caches hits and misses and records the queries spent", async () => {
    const d = deps();
    const result = await runCompanySizeBackfill({ dryRun: false }, d);
    expect(result).toMatchObject({ searched: 2, found: 1, notFound: 1 });
    expect(d.saveSize).toHaveBeenCalledTimes(2);
    expect(d.recordQueries).toHaveBeenCalledTimes(2);
    expect(d.recordQueries).toHaveBeenCalledWith(1);
  });

  it("catches up queries a cut-off run spent but never recorded", async () => {
    const cache = new Map<string, CompanySize>([["brightline", { companyKey: "brightline", name: "Brightline", lookedUpAt: "x" }]]);
    const d = deps({ loadCache: async () => cache, recordedQueries: async () => 0 });
    const result = await runCompanySizeBackfill({ dryRun: false }, d);
    expect(d.recordQueries).toHaveBeenCalledWith(1);
    expect(result).toMatchObject({ searched: 1, usageCaughtUp: 1 });
  });

  it("fills missing headcounts from the cache", () => {
    const sizes = new Map<string, CompanySize>([["tandem", { companyKey: "tandem", name: "Tandem", employeeCount: 51, lookedUpAt: "x" }]]);
    const out = applyCompanySizes([row("Tandem"), row("Northwind", { extracted: { company: "Northwind", companyEmployeeCount: 170 } })], sizes);
    expect(out[0]!.extracted!.companyEmployeeCount).toBe(51);
    expect(out[1]!.extracted!.companyEmployeeCount).toBe(170);
  });
});
