import { describe, expect, it } from "vitest";
import { userProfile } from "../../config/userProfile.js";
import { deriveClaimableStackFromText } from "../../lib/claimableStack.js";
import {
  evaluateDisjunctiveLanguageRequirement,
  filterGapsAfterDisjunctiveMatch,
} from "../../lib/disjunctiveLanguageRequirement.js";
import { analyzeStackMismatch } from "../../lib/stackMismatchAnalysis.js";
import { storedJob } from "./fixtures/any-of-language-list-job.js";

// Same composition as evaluateRules: stack gaps minus languages cleared by a satisfied any-of group.
const gapsFor = (job: unknown) => {
  const claimable = deriveClaimableStackFromText(
    [userProfile.headline, ...userProfile.strengths, "TypeScript Node.js JavaScript"].join(" "),
  );
  const analysis = analyzeStackMismatch(job as any, claimable);
  const disjunctive = evaluateDisjunctiveLanguageRequirement(job as any, claimable);
  return filterGapsAfterDisjunctiveMatch(analysis.coreLanguageGap, disjunctive);
};

describe("any-of language lists", () => {
  it("clears Rust (and the other listed languages) when JavaScript satisfies Octoforge's list", () => {
    const gaps = gapsFor(storedJob);
    expect(gaps).not.toContain("Rust");
    expect(gaps).not.toContain("Go");
  });

  it("still flags Rust when it is the only required language", () => {
    const rustOnly = {
      ...storedJob,
      stack: ["Rust"],
      requiredSkills: ["3+ years of production Rust experience"],
      requirements: ["3+ years of production Rust experience is required."],
      skillTags: [{ term: "Rust", sourceQuote: "3+ years of production Rust experience is required.", strength: "REQUIRED" }],
      rawText: "Systems Engineer.\nRequired: 3+ years of production Rust experience is required.",
    };
    expect(gapsFor(rustOnly)).toContain("Rust");
  });
});
