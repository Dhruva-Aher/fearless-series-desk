import { describe, expect, it } from "vitest";
import { paretoDominates, paretoFrontier, type MultiObjectiveCandidate } from "./pareto";

describe("Pareto-efficient alternative selection", () => {
  it("keeps non-dominated trade-offs and drops strictly dominated alternatives", () => {
    const lowBreakHighEdit: MultiObjectiveCandidate = {
      id: "low-break",
      breakingScenarios: 0,
      changedSelections: 2,
      worstCaseUncoveredRoles: 0,
      remainingFlexibility: 12,
    };
    const oneEditSomeBreak: MultiObjectiveCandidate = {
      id: "one-edit",
      breakingScenarios: 1,
      changedSelections: 1,
      worstCaseUncoveredRoles: 1,
      remainingFlexibility: 14,
    };
    const dominated: MultiObjectiveCandidate = {
      id: "dominated",
      breakingScenarios: 2,
      changedSelections: 2,
      worstCaseUncoveredRoles: 1,
      remainingFlexibility: 10,
    };

    expect(paretoDominates(lowBreakHighEdit, dominated)).toBe(true);
    expect(paretoDominates(oneEditSomeBreak, dominated)).toBe(true);
    expect(paretoDominates(lowBreakHighEdit, oneEditSomeBreak)).toBe(false);
    expect(paretoDominates(oneEditSomeBreak, lowBreakHighEdit)).toBe(false);

    const frontier = paretoFrontier([lowBreakHighEdit, oneEditSomeBreak, dominated]);
    expect(frontier.map((c) => c.id)).toEqual(["low-break", "one-edit"]);
  });
});
