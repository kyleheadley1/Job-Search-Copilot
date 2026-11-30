import { describe, expect, it } from "vitest";
import { userProfile } from "../../config/userProfile.js";
import { deriveClaimableStackFromText } from "../../lib/claimableStack.js";
import {
  evaluateDisjunctiveLanguageRequirement,
  filterGapsAfterDisjunctiveMatch,
} from "../../lib/disjunctiveLanguageRequirement.js";
import { analyzeStackMismatch } from "../../lib/stackMismatchAnalysis.js";
import { storedJob } from "./fixtures/etc-language-list-job.js";

const claimable = () =>
  deriveClaimableStackFromText(
    [userProfile.headline, ...userProfile.strengths, "TypeScript Node.js JavaScript"].join(" "),
  );
const gapsFor = (job: unknown) => {
  const c = claimable();
  const analysis = analyzeStackMismatch(job as any, c);
  return filterGapsAfterDisjunctiveMatch(
    analysis.coreLanguageGap,
    evaluateDisjunctiveLanguageRequirement(job as any, c),
  );
};

describe("'(A, B, etc.)' lists are any-of choices", () => {
  it("clears Python when Node satisfies 'a server-side language (Python, Node, etc.)'", () => {
    expect(gapsFor(storedJob)).not.toContain("Python");
    const groups = evaluateDisjunctiveLanguageRequirement(storedJob as any, claimable()).groups;
    expect(groups.some((g) => g.kind === "conjunctive_mandatory")).toBe(false);
  });

  it("still flags Python when the server-side list has no claimable option", () => {
    const req = "Proficiency in a modern frontend framework (React, Vue, etc.) and a server-side language (Python, Ruby, etc.)";
    const job = {
      ...storedJob,
      requirements: [req],
      requiredSkills: ["React", "Python", "Ruby"],
      stack: ["React", "Vue", "Python", "Ruby"],
      skillTags: ["React", "Vue", "Python", "Ruby"].map((term) => ({ term, sourceQuote: req, strength: "REQUIRED" })),
      rawText: `Requirements:\n - ${req}`,
    };
    expect(gapsFor(job)).toContain("Python");
  });
});
