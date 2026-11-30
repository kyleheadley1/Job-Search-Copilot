import { describe, expect, it } from "vitest";
import { computeGapDock, specializationGapAlreadyInStackFit } from "../../lib/compositeScoring.js";
import { userProfile } from "../../config/userProfile.js";

// Cohere FDE, Agentic Platform: production Python required; Python cost 8/20 stackFit,
// then a 13-point backend dock and story/overlap caps on top (35 total).
const pythonGap = {
  kind: "backend_stack",
  name: "Python backend",
  jdSide: "Python",
  resumeSide: "Node",
  severity: "central",
  dock: 13,
} as const;

const rules = (over: Record<string, unknown> = {}) =>
  ({ stackMismatch: true, coreLanguageGap: ["Python"], specializationGap: pythonGap, ...over }) as any;

describe("a required-language gap is charged once", () => {
  it("skips the backend dock when the same language already capped stackFit", () => {
    expect(specializationGapAlreadyInStackFit(rules())).toBe(true);
    expect(computeGapDock(rules(), userProfile)).toBe(0);
  });

  it("keeps the dock when stackFit was not capped for that language", () => {
    expect(computeGapDock(rules({ stackMismatch: false }), userProfile)).toBe(13);
    expect(computeGapDock(rules({ coreLanguageGap: ["Go"] }), userProfile)).toBe(13);
  });

  it("keeps non-language specialization docks", () => {
    const design = { ...pythonGap, kind: "design_figma", jdSide: "Figma" };
    expect(computeGapDock(rules({ specializationGap: design }), userProfile)).toBe(13);
  });
});
