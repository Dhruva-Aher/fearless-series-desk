import { describe, expect, it } from "vitest";
import type { RolePools } from "@/lib/scenario/feasibility";
import { assessComposition, assignRoles, remainingRoleOptions } from "./composition";
import { analyzeTerminalResilience } from "./resilience";
import { assessGameDraft } from "./validate";
import { createBo5TradeoffPlan, bo5TradeoffRolePools } from "@/lib/data/demo-plan";
import { illustrativeC9RolePools } from "@/lib/scenario/simulate";
import { lockEligibility, lockGame } from "@/lib/fearless/locks";
import { toggleGameChampion } from "@/lib/fearless/engine";

const pools: RolePools = {
  top: ["ksante", "renekton"],
  jungle: ["sejuani", "kindred", "maokai"],
  mid: ["azir"],
  bot: ["jinx"],
  support: ["rakan", "maokai"],
};

describe("composition matching", () => {
  it("assigns five distinct champions to five roles and rejects a missing jungle", () => {
    const feasible = assessComposition({
      championIds: ["ksante", "sejuani", "azir", "jinx", "rakan"],
      pools,
    });
    expect(feasible.status).toBe("feasible");
    expect(new Set(feasible.assignments.map((row) => row.role)).size).toBe(5);
    expect(new Set(feasible.assignments.map((row) => row.championId)).size).toBe(5);

    const broken = assessComposition({
      championIds: ["ksante", "renekton", "azir", "jinx", "rakan"],
      pools,
    });
    expect(broken.status).toBe("role-infeasible");
    expect(broken.uncoveredRoles).toContain("jungle");
    expect(broken.replacements.some((row) => row.championId === "sejuani")).toBe(true);
  });

  it("rejects a lock whose champion is not in the assignment", () => {
    expect(assignRoles(["ksante", "sejuani", "azir", "jinx", "rakan"], pools, [{ championId: "maokai", role: "support" }])).toEqual([]);
  });

  it("matches an independent exhaustive role search on flex boards", () => {
    const boards = [
      ["maokai", "ksante", "azir", "jinx", "rakan"],
      ["ksante", "renekton", "azir", "jinx", "rakan"],
      ["maokai", "ksante", "azir", "jinx"],
    ];
    const independent = (picked: string[]) => {
      const used = new Set<string>();
      const place = (index: number): boolean => {
        if (index >= picked.length) return true;
        for (const role of ["top", "jungle", "mid", "bot", "support"] as const) {
          if (used.has(role) || !pools[role].includes(picked[index])) continue;
          used.add(role);
          if (place(index + 1)) return true;
          used.delete(role);
        }
        return false;
      };
      return place(0);
    };
    for (const picked of boards) {
      expect(assignRoles(picked, pools).length === picked.length).toBe(independent(picked));
    }
  });

  it("does not let one flex champion fill two roles", () => {
    const assignments = assignRoles(["maokai", "ksante", "azir", "jinx", "rakan"], pools);
    expect(assignments.filter((row) => row.championId === "maokai")).toHaveLength(1);
  });

  it("keeps partial drafts open only when a completion remains possible", () => {
    const open = assessComposition({ championIds: ["ksante", "sejuani"], pools });
    expect(open.status).toBe("partial");
    expect(open.feasible).toBe(true);
    const closed = assessComposition({
      championIds: ["ksante"],
      pools,
      unavailableChampionIds: ["sejuani", "kindred", "maokai"],
    });
    expect(closed.feasible).toBe(false);
  });

  it("finds a completion in the full illustrative pool instead of stopping after 16 champions", () => {
    const illustrative = illustrativeC9RolePools();
    expect(illustrative.top).toHaveLength(7);
    expect(illustrative.jungle).toHaveLength(8);
    expect(illustrative.mid).toHaveLength(8);
    expect(illustrative.bot).toHaveLength(7);
    expect(illustrative.support).toHaveLength(9);
    const empty = assessComposition({ championIds: [], pools: illustrative });
    expect(empty.status).toBe("partial");
    expect(empty.feasible).toBe(true);
    expect(empty.explanations.join(" ")).not.toContain("no remaining pool champion");
  });

  it("reports remaining options without treating a shared flex as two champions", () => {
    const remaining = remainingRoleOptions({
      pools,
      unavailableChampionIds: ["sejuani", "kindred"],
    });
    expect(remaining.jungle).toEqual(["maokai"]);
    expect(remaining.support).toEqual(["maokai", "rakan"]);
    const resilience = analyzeTerminalResilience({
      gameIndex: 5,
      pools,
      unavailableChampionIds: ["sejuani", "kindred", "rakan"],
    });
    expect(resilience.roles.find((role) => role.role === "jungle")?.optionCount).toBe(1);
    expect(resilience.feasible).toBe(false);
  });

  it("counts assignments across the full live pool rather than the first 18 champions", () => {
    const illustrative = analyzeTerminalResilience({
      gameIndex: 5,
      pools: illustrativeC9RolePools(),
      unavailableChampionIds: [],
    });
    const exercise = analyzeTerminalResilience({
      gameIndex: 5,
      pools: bo5TradeoffRolePools().c9,
      unavailableChampionIds: [],
    });
    expect(illustrative.feasible).toBe(true);
    expect(illustrative.uniqueAssignments).toBeGreaterThan(0);
    expect(exercise.feasible).toBe(true);
    expect(exercise.uniqueAssignments).toBeGreaterThan(0);
  });
});

describe("lock role feasibility", () => {
  it("blocks a Fearless-legal Game 1 that has no jungler under the exercise pools", () => {
    const poolsForDemo = bo5TradeoffRolePools();
    let state = createBo5TradeoffPlan();
    state = toggleGameChampion(state, 1, "plannedPicks", "sejuani");
    state = toggleGameChampion(state, 1, "plannedPicks", "renekton");
    expect(lockEligibility(state, 1).ok).toBe(true);
    const blocked = lockEligibility(state, 1, { c9Pools: poolsForDemo.c9, opponentPools: poolsForDemo.opponent });
    expect(blocked.ok).toBe(false);
    expect(blocked.ok === false && blocked.message.toLowerCase()).toContain("jungle");
    expect(() => lockGame(state, 1, { c9Pools: poolsForDemo.c9, opponentPools: poolsForDemo.opponent })).toThrow(/jungle/i);
    const overridden = lockEligibility(state, 1, {
      c9Pools: poolsForDemo.c9,
      opponentPools: poolsForDemo.opponent,
      allowOffMeta: true,
    });
    expect(overridden.ok).toBe(true);
  });

  it("accepts both exercise Game 1 compositions", () => {
    const demoPools = bo5TradeoffRolePools();
    const keep = createBo5TradeoffPlan();
    expect(assessGameDraft(keep, 1, { c9Pools: demoPools.c9, opponentPools: demoPools.opponent }).c9?.status).toBe("feasible");
    let alt = toggleGameChampion(keep, 1, "plannedPicks", "sejuani");
    alt = toggleGameChampion(alt, 1, "plannedPicks", "kindred");
    expect(assessGameDraft(alt, 1, { c9Pools: demoPools.c9, opponentPools: demoPools.opponent }).lockable).toBe(true);
  });
});

describe("randomized composition invariants", () => {
  it("never assigns one champion to two roles or one role twice", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    for (let seed = 1; seed <= 40; seed += 1) {
      const rolePools = {
        top: ids.filter((_, index) => (seed + index) % 3 !== 0),
        jungle: ids.filter((_, index) => (seed + index) % 2 === 0),
        mid: ids.filter((_, index) => (seed * index) % 3 !== 1),
        bot: ids.filter((_, index) => (seed + index) % 4 !== 0),
        support: ids.filter((_, index) => (seed + index) % 5 !== 0),
      };
      const picked = ids.filter((_, index) => (seed + index) % 2 === 0).slice(0, 5);
      const assignments = assignRoles(picked, rolePools);
      expect(new Set(assignments.map((row) => row.championId)).size).toBe(assignments.length);
      expect(new Set(assignments.map((row) => row.role)).size).toBe(assignments.length);
      for (const row of assignments) {
        expect(rolePools[row.role]).toContain(row.championId);
        expect(picked).toContain(row.championId);
      }
    }
  });
});
