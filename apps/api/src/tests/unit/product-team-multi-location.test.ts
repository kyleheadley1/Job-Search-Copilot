import { describe, expect, it } from "vitest";
import { evaluateRules } from "../../agents/jobAgent/rules.js";
import { userProfile } from "../../config/userProfile.js";
import { detectFinanceClampContext, detectStaffAugContractRole } from "../../lib/scoringClampLayer.js";
import { productTeamJob } from "./fixtures/product-team-multi-location-job.js";

describe("Paylane Backend Engineer (Lumen)", () => {
  const job = productTeamJob as any;

  it("does not fire the location gate when the posting names no work location", () => {
    const rules = evaluateRules(job, userProfile, { activeResumeType: "BASE" });
    expect(rules.locationMismatch).toBe(false);
  });

  it("still fires the location gate when the posting names a non-commutable office", () => {
    const sf = {
      ...job,
      location: "South San Francisco, CA",
      rawText: job.rawText.replace("In-person", "In-person · Location: South San Francisco, CA"),
    };
    const rules = evaluateRules(sf, userProfile, { activeResumeType: "BASE" });
    expect(rules.locationMismatch).toBe(true);
  });

  it("treats a product team named in the title as the employer's team, not a staffing placement", () => {
    const rules = evaluateRules(job, userProfile, { activeResumeType: "BASE" });
    const ctx = detectFinanceClampContext(job, rules);
    expect(ctx.staffingPlacement).toBe(false);
    expect(ctx.financePenalty).toBe(false);
    expect(detectStaffAugContractRole(job)).toBe(false);
  });
});
