import { describe, expect, it } from "vitest";
import { detectDesignFigmaSpecializationGap } from "../../lib/capabilityGap.js";
import { detectFullTimeYearsRequirement } from "../../lib/fullTimeExperienceRequirement.js";
import { computeGapDock } from "../../lib/compositeScoring.js";
import { userProfile } from "../../config/userProfile.js";

const FIGMA_RESP =
  "Build user-facing features in our web app, working from designs in Figma and our shared component library";
const YEARS_REQ = "At least 2 years of software engineering experience in formal, full-time work environments";

// Junior full-stack posting whose years bar requires "formal, full-time" experience and mentions Figma designs.
const posting = {
  company: "Acme",
  title: "Junior Fullstack Engineer",
  stack: ["TypeScript", "React", "Node", "Figma", "Postgres"],
  requiredSkills: ["TypeScript", "Node.js", "React"],
  responsibilities: [FIGMA_RESP],
  requirements: [YEARS_REQ, "Built web interfaces with React and TypeScript"],
  skillTags: [
    { term: "Figma", sourceQuote: `- ${FIGMA_RESP}`, strength: "REQUIRED" },
    { term: "React", sourceQuote: "- Built web interfaces with React and TypeScript", strength: "REQUIRED" },
  ],
  rawText: `Responsibilities\n- ${FIGMA_RESP}\nRequired\n- ${YEARS_REQ}\n- Built web interfaces with React and TypeScript`,
} as any;

const resume = "Full-stack engineer. React, TypeScript, Node.js, Express, MongoDB.";

describe("Building from Figma designs is not a design requirement", () => {
  it("no design/Figma gap when Figma only appears as designs to build from", () => {
    expect(detectDesignFigmaSpecializationGap(posting, resume)).toBeUndefined();
  });

  it("still flags a real design-tool requirement", () => {
    const designer = {
      ...posting,
      requirements: ["Strong Figma skills and a design portfolio"],
      skillTags: [{ term: "Figma", sourceQuote: "Strong Figma skills and a design portfolio", strength: "REQUIRED" }],
      rawText: "Required\n- Strong Figma skills and a design portfolio",
    };
    expect(detectDesignFigmaSpecializationGap(designer, resume)).toBeDefined();
  });
});

describe("formal / full-time years requirements", () => {
  it("detects 'years ... in formal, full-time work environments'", () => {
    expect(detectFullTimeYearsRequirement(posting)).toMatchObject({ active: true, years: 2 });
  });

  it("ignores a plain years bar and an employment-type line", () => {
    const plain = { ...posting, requirements: ["2+ years building production software"], rawText: "Type: Full-time\n2+ years building production software" };
    expect(detectFullTimeYearsRequirement(plain).active).toBe(false);
  });

  it("docks when the profile has no formal full-time engineering years", () => {
    const rules = { fullTimeExperienceGap: true } as any;
    expect(computeGapDock(rules, userProfile)).toBeGreaterThan(0);
    expect(computeGapDock({} as any, userProfile)).toBe(0);
  });
});
