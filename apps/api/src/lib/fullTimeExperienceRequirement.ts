import type { ExtractedJobData } from "../types/job.js";

/**
 * "At least 2 years of software engineering experience in formal, full-time work environments."
 * A years bar qualified this way screens out contract, residency, and project experience even
 * when the total years would pass (Quo, Nov 2026). A bare "Type: Full-time" line is not this.
 */
const QUALIFIER = String.raw`(?:formal|full[-\s]?time|w-?2|non[-\s]?contract|salaried|in[-\s]?house)`;
const YEARS = String.raw`(\d+)\s*\+?\s*(?:or\s+more\s+)?(?:years?|yrs?)`;
const YEARS_THEN_QUALIFIER = new RegExp(`${YEARS}[^.\\n]{0,90}?\\b${QUALIFIER}\\b`, "i");
const QUALIFIER_THEN_YEARS = new RegExp(`\\b${QUALIFIER}\\b[^.\\n]{0,40}?${YEARS}`, "i");
/** "Full-time" as an employment type, not a qualifier on experience. */
const EMPLOYMENT_TYPE_LINE = /^\s*(?:type|employment(?:\s+type)?|job\s+type|schedule)\s*:/i;

export type FullTimeYearsRequirement = { active: boolean; years?: number; sourceQuote?: string };

export const detectFullTimeYearsRequirement = (job: ExtractedJobData): FullTimeYearsRequirement => {
  const lines = [...((job as { requirements?: string[] }).requirements ?? []), ...(job.rawText ?? "").split(/\n/)]
    .flatMap((line) => line.split(/(?<=[.;])\s+/))
    .map((line) => line.trim())
    .filter((line) => line && !EMPLOYMENT_TYPE_LINE.test(line));
  for (const line of lines) {
    if (!/\bexperience\b/i.test(line)) continue;
    const m = line.match(YEARS_THEN_QUALIFIER) ?? line.match(QUALIFIER_THEN_YEARS);
    if (!m?.[1]) continue;
    const years = Number(m[1]);
    if (!Number.isFinite(years) || years <= 0 || years > 20) continue;
    return { active: true, years, sourceQuote: line.slice(0, 240) };
  }
  return { active: false };
};

/** Docked once in computeGapDock when the profile's formal full-time years fall short. */
export const FULL_TIME_YEARS_DOCK = 10;
