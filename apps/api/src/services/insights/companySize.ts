import { getDb } from "../../config/mongo.js";
import { parseEmployeeCountLine } from "../../lib/companyEmployeeCount.js";
import { BRAND_EMPLOYER_RE } from "../../lib/employerScale.js";
import { normalizeCompany } from "../gmail/gmailApplications.js";
import type { SerperResult } from "../gmail/jdRecovery/serperClient.js";
import type { InsightRow } from "./dataset.js";

/**
 * One-time headcount lookup for companies whose size the postings never stated. One web search per
 * company; the count is read from LinkedIn / Crunchbase snippets with plain parsing (no LLM call), so
 * the only cost is the search. Results are cached per company, misses included, so nothing is
 * searched twice.
 */

/** Paid Serper pricing is about $1 per 1,000 queries; the free grant costs nothing. */
export const SERPER_USD_PER_QUERY = 0.001;
export const DEFAULT_CAP_USD = 2;
export const MAX_COMPANIES_PER_RUN = 600;

export type CompanySize = {
  companyKey: string;
  name: string;
  employeeCount?: number;
  sourceUrl?: string;
  sourceSnippet?: string;
  lookedUpAt: string;
};

const CRUNCHBASE_RE = /number\s+of\s+employees[:\s]*(\d{1,3}(?:,\d{3})?)\s*(?:-|to|\+)/i;
const COMPANY_SIZE_RE = /company\s+size[:\s]*(\d{1,3}(?:,\d{3})?)\s*(?:-|\+)/i;

const words = (s: string) => normalizeCompany(s).split(" ").filter((w) => w.length > 1);

/** The result must name the company in its title, so "Clarity" doesn't pick up another Clarity's page. */
const resultIsAboutCompany = (company: string, r: SerperResult): boolean => {
  const want = words(company);
  if (!want.length) return false;
  const title = normalizeCompany(r.title);
  return want.every((w) => title.split(" ").includes(w));
};

const countFromText = (text: string): number | undefined => {
  const cb = text.match(CRUNCHBASE_RE) ?? text.match(COMPANY_SIZE_RE);
  if (cb?.[1]) return Number(cb[1].replace(/,/g, ""));
  return parseEmployeeCountLine(text);
};

/** First headcount found in a result about this company; LinkedIn and Crunchbase pages first. */
export const parseHeadcountFromResults = (
  company: string,
  results: SerperResult[],
): Pick<CompanySize, "employeeCount" | "sourceUrl" | "sourceSnippet"> => {
  const ordered = [...results].sort((a, b) => sourceRank(a.link) - sourceRank(b.link));
  for (const r of ordered) {
    if (!resultIsAboutCompany(company, r)) continue;
    const text = `${r.title}\n${r.snippet ?? ""}`;
    const count = countFromText(text);
    if (count != null && count > 0) return { employeeCount: count, sourceUrl: r.link, sourceSnippet: (r.snippet ?? "").slice(0, 200) };
  }
  return {};
};

const sourceRank = (link: string): number =>
  /linkedin\.com\/company/i.test(link) ? 0 : /crunchbase\.com/i.test(link) ? 1 : 2;

export const searchQueryFor = (company: string): string => `"${company}" company size employees linkedin`;

/** Unique companies in decided rows whose size is still unknown and that aren't cached yet. */
export const companiesNeedingLookup = (
  rows: InsightRow[],
  cached: Set<string>,
): Array<{ companyKey: string; name: string }> => {
  const out = new Map<string, string>();
  for (const r of rows) {
    if (r.outcome === "too_early") continue;
    if (r.extracted?.companyEmployeeCount || r.startupStageHint) continue;
    if (BRAND_EMPLOYER_RE.test(r.company)) continue;
    const key = normalizeCompany(r.company);
    if (!key || cached.has(key) || out.has(key)) continue;
    out.set(key, r.company);
  }
  return [...out.entries()].map(([companyKey, name]) => ({ companyKey, name }));
};

/** Fill missing headcounts from the cache. */
export const applyCompanySizes = (rows: InsightRow[], sizes: Map<string, CompanySize>): InsightRow[] =>
  rows.map((r) => {
    if (!r.extracted || r.extracted.companyEmployeeCount) return r;
    const hit = sizes.get(normalizeCompany(r.company));
    return hit?.employeeCount ? { ...r, extracted: { ...r.extracted, companyEmployeeCount: hit.employeeCount } } : r;
  });

type SizeDoc = Omit<CompanySize, "companyKey"> & { _id: string };

export const companySizesRepository = {
  async collection() {
    return (await getDb()).collection<SizeDoc>("company_sizes");
  },
  async all(): Promise<Map<string, CompanySize>> {
    const docs = await (await this.collection()).find({}).toArray();
    return new Map(docs.map(({ _id, ...rest }) => [_id, { companyKey: _id, ...rest }]));
  },
  async save(size: CompanySize): Promise<void> {
    const { companyKey, ...rest } = size;
    await (await this.collection()).replaceOne({ _id: companyKey }, rest, { upsert: true });
  },
};

export type BackfillDeps = {
  loadRows: () => Promise<InsightRow[]>;
  loadCache: () => Promise<Map<string, CompanySize>>;
  saveSize: (size: CompanySize) => Promise<void>;
  search: (query: string) => Promise<SerperResult[]>;
  serperConfigured: () => boolean;
  /** Lifetime Serper queries used and the configured cap. */
  serperUsage: () => Promise<{ queries: number; cap: number }>;
  recordQueries: (n: number) => Promise<void>;
  /** Company-size queries already recorded in Serper usage. */
  recordedQueries: () => Promise<number>;
  now?: () => Date;
};

export type BackfillInput = { dryRun?: boolean; maxCompanies?: number; capUsd?: number };

export const runCompanySizeBackfill = async (input: BackfillInput, deps: BackfillDeps) => {
  const capUsd = Math.min(input.capUsd ?? DEFAULT_CAP_USD, 5);
  const [rows, cache, usage] = await Promise.all([deps.loadRows(), deps.loadCache(), deps.serperUsage()]);
  const needed = companiesNeedingLookup(rows, new Set(cache.keys()));
  const creditsLeft = Math.max(0, usage.cap - usage.queries);
  const limit = Math.min(
    needed.length,
    input.maxCompanies ?? MAX_COMPANIES_PER_RUN,
    Math.floor(capUsd / SERPER_USD_PER_QUERY),
    creditsLeft,
  );
  const plan = {
    companiesUnknown: needed.length,
    alreadyCached: cache.size,
    willSearch: limit,
    serperCreditsLeft: creditsLeft,
    serperCreditsAfter: creditsLeft - limit,
    maxCostUsd: Math.round(limit * SERPER_USD_PER_QUERY * 100) / 100,
    capUsd,
    note: "Cost is only web search: free from Serper's grant, or about $1 per 1,000 queries when paid. No OpenAI calls.",
  };
  if (input.dryRun !== false) {
    return { dryRun: true as const, ...plan, sample: needed.slice(0, 15).map((c) => c.name) };
  }
  if (!deps.serperConfigured()) throw new Error("SERPER_API_KEY is not configured");
  // Every cached company cost one query. Catch up any a cut-off run never recorded.
  const unrecorded = cache.size - (await deps.recordedQueries());
  if (unrecorded > 0) await deps.recordQueries(unrecorded);
  const now = deps.now ?? (() => new Date());
  let found = 0;
  let searched = 0;
  const failures: string[] = [];
  for (const c of needed.slice(0, limit)) {
    try {
      const results = await deps.search(searchQueryFor(c.name));
      searched += 1;
      // Recorded per query so a run cut off midway still counts what it spent.
      await deps.recordQueries(1);
      const hit = parseHeadcountFromResults(c.name, results);
      if (hit.employeeCount) found += 1;
      await deps.saveSize({ companyKey: c.companyKey, name: c.name, ...hit, lookedUpAt: now().toISOString() });
    } catch (error) {
      failures.push(`${c.name}: ${error instanceof Error ? error.message : String(error)}`);
      if (failures.length >= 5) break;
    }
  }
  return {
    dryRun: false as const,
    ...plan,
    searched,
    found,
    notFound: searched - found,
    costUsd: Math.round(searched * SERPER_USD_PER_QUERY * 100) / 100,
    failures,
    ...(unrecorded > 0 ? { usageCaughtUp: unrecorded } : {}),
  };
};
