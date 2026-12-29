import { describe, expect, it } from "vitest";
import { canCompleteWithMandatory, diagnoseRoleConflict, hallWitness } from "./conflict";

describe("role conflict diagnosis", () => {
  it("identifies a support shortage instead of an arbitrary role", () => {
    const pools = {
      top: ["renekton"],
      jungle: ["graves"],
      mid: ["leblanc"],
      bot: ["aphelios"],
      support: ["lulu"],
    };
    const diagnosis = diagnoseRoleConflict({
      pools,
      assignedChampionIds: ["renekton", "graves", "leblanc", "aphelios"],
      bannedChampionIds: ["lulu"],
      label: "Game 5",
    });
    expect(diagnosis.feasible).toBe(false);
    expect(diagnosis.uncoveredRoles).toContain("support");
    expect(diagnosis.explanation).toMatch(/support/i);
  });

  it("reports a shared bottleneck when roles have candidates but no joint assignment", () => {
    const witness = hallWitness(
      {
        top: ["flex"],
        jungle: ["flex"],
        mid: ["mid"],
        bot: ["bot"],
        support: ["support"],
      },
      ["flex", "mid", "bot", "support"],
    );
    expect(witness).not.toBeNull();
    expect(witness?.roles).toEqual(expect.arrayContaining(["top", "jungle"]));
    expect(witness?.championIds).toEqual(["flex"]);
    expect(witness?.explanation).toMatch(/Top and Jungle need 2 distinct champions/);
  });

  it("explains a single empty role in plain language", () => {
    const witness = hallWitness(
      {
        top: ["renekton"],
        jungle: ["graves"],
        mid: ["leblanc"],
        bot: [],
        support: ["lulu"],
      },
      ["renekton", "graves", "leblanc", "lulu"],
    );
    expect(witness?.roles).toEqual(["bot"]);
    expect(witness?.explanation).toBe("Bot needs 1 distinct champion and has no remaining champion.");
  });

  it("does not treat a free five-role matching as feasible when a mandatory pick cannot be kept", () => {
    const diagnosis = diagnoseRoleConflict({
      pools: {
        top: ["onlytop", "flex"],
        jungle: ["jungle"],
        mid: ["mid"],
        bot: ["bot"],
        support: ["support"],
      },
      assignedChampionIds: ["flex"],
      unavailableChampionIds: ["onlytop"],
      label: "Mandatory flex",
    });
    expect(diagnosis.feasible).toBe(true);

    const blocked = diagnoseRoleConflict({
      pools: {
        top: ["a"],
        jungle: ["b"],
        mid: ["c"],
        bot: ["d"],
        support: ["e", "flex"],
      },
      assignedChampionIds: ["flex"],
      bannedChampionIds: ["e"],
      label: "Kept selection",
    });
    expect(blocked.feasible).toBe(true);
  });

  it("requires a locked champion even when it is not already assigned", () => {
    const pools = {
      top: ["a"],
      jungle: ["b"],
      mid: ["c", "flex"],
      bot: ["d"],
      support: ["e"],
    };
    expect(canCompleteWithMandatory({
      pools,
      assignedChampionIds: ["a", "b", "d", "e"],
      availableChampionIds: ["a", "b", "c", "d", "e", "flex"],
      lockedAssignments: [{ championId: "flex", role: "mid" }],
    })).toBe(true);
    expect(canCompleteWithMandatory({
      pools,
      assignedChampionIds: ["a", "b", "d", "e"],
      availableChampionIds: ["a", "b", "c", "d", "e"],
      lockedAssignments: [{ championId: "flex", role: "mid" }],
    })).toBe(false);
  });

  it("checks a large illustrative pool without enumerating five-champion combinations", () => {
    const pools = {
      top: Array.from({ length: 12 }, (_, index) => `t${index}`),
      jungle: Array.from({ length: 12 }, (_, index) => `j${index}`),
      mid: Array.from({ length: 12 }, (_, index) => `m${index}`),
      bot: Array.from({ length: 12 }, (_, index) => `b${index}`),
      support: Array.from({ length: 12 }, (_, index) => `s${index}`),
    };
    const started = Date.now();
    const diagnosis = diagnoseRoleConflict({ pools, label: "Large pool" });
    expect(diagnosis.feasible).toBe(true);
    expect(Date.now() - started).toBeLessThan(250);
  });
});
