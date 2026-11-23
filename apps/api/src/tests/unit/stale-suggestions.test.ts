import { describe, expect, it } from "vitest";
import { dropStaleSuggestions } from "../../services/agent/dailyAgent.js";

const suggestion = (id: string, kind: string, appKey: string) =>
  ({ id, kind, appKey, company: "X", role: null, title: id, priority: 3, draftable: true, reason: "", writtenBy: "rules", status: "open", createdAt: "", updatedAt: "" }) as any;
const app = (key: string, status: string, trackerStatus?: string) => ({ key, status, trackerStatus }) as any;

describe("dropStaleSuggestions", () => {
  it("hides saved next steps for an application that has since been rejected", () => {
    const out = dropStaleSuggestions(
      [suggestion("thank_you:cc::fellowship:2", "thank_you", "cc::fellowship"), suggestion("follow_up:b::x:1", "follow_up", "b::x")],
      [app("cc::fellowship", "rejected"), app("b::x", "interviewing")],
      null,
    );
    expect(out.map((s) => s.id)).toEqual(["follow_up:b::x:1"]);
  });

  it("hides time-bound suggestions the live rules no longer produce", () => {
    const out = dropStaleSuggestions(
      [suggestion("thank_you:b::x:2", "thank_you", "b::x"), suggestion("thank_you:b::x:3", "thank_you", "b::x")],
      [app("b::x", "interviewing")],
      [{ id: "thank_you:b::x:3", kind: "thank_you" } as any],
    );
    expect(out.map((s) => s.id)).toEqual(["thank_you:b::x:3"]);
  });

  it("hides suggestions for applications closed in the tracker", () => {
    const out = dropStaleSuggestions([suggestion("follow_up:c::y:1", "follow_up", "c::y")], [app("c::y", "applied", "lapsed")], null);
    expect(out).toEqual([]);
  });
});
