import { describe, expect, it } from "vitest";
import type { RolePools } from "@/lib/scenario/feasibility";
import { completeJointComposition } from "./joint-completion";
import { evaluateJointFeasibility } from "./joint-feasibility";

const viPools = {
  c9: {
    top: ["ksante"],
    jungle: ["vi"],
    mid: ["azir"],
    bot: ["jinx"],
    support: ["lulu"],
  } satisfies RolePools,
  opponent: {
    top: ["ornn"],
    jungle: ["vi"],
    mid: ["ahri"],
    bot: ["varus"],
    support: ["rell"],
  } satisfies RolePools,
};

const disjointPools = {
  c9: {
    top: ["ksante"],
    jungle: ["maokai"],
    mid: ["azir"],
    bot: ["jinx"],
    support: ["lulu"],
  } satisfies RolePools,
  opponent: {
    top: ["ornn"],
    jungle: ["skarner"],
    mid: ["ahri"],
    bot: ["varus"],
    support: ["rell"],
  } satisfies RolePools,
};

describe("joint feasibility contract", () => {
  it("detects a shared mandatory jungler that each team could take alone", () => {
    const result = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: viPools.c9,
      opponentPools: viPools.opponent,
      label: "Game 1",
    });
    const joint = completeJointComposition({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: viPools.c9,
      opponentPools: viPools.opponent,
    });
    expect(result.status).toBe("infeasible");
    expect(result.feasible).toBe(false);
    expect(result.explanation).toMatch(/Both teams require Vi for jungle/);
    expect(joint.status).toBe("conflict");
  });

  it("accepts disjoint pools as jointly feasible", () => {
    const result = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: disjointPools.c9,
      opponentPools: disjointPools.opponent,
    });
    expect(result.status).toBe("jointly-feasible");
    expect(result.feasible).toBe(true);
  });

  it("does not treat missing opponent pools as proof of joint infeasibility", () => {
    const result = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: viPools.c9,
      opponentPools: null,
    });
    expect(result.status).toBe("c9-only-feasible");
    expect(result.feasible).toBe(true);
    expect(result.explanation).toMatch(/unknown/i);
  });

  it("keeps existing flex selections reassignable", () => {
    const pools: RolePools = {
      top: ["gnar"],
      jungle: ["maokai", "vi"],
      mid: ["azir"],
      bot: ["jinx"],
      support: ["maokai", "lulu"],
    };
    const opponent: RolePools = {
      top: ["ornn"],
      jungle: ["skarner"],
      mid: ["ahri"],
      bot: ["varus"],
      support: ["rell"],
    };
    const result = evaluateJointFeasibility({
      c9Picks: ["maokai"],
      opponentPicks: [],
      c9Pools: pools,
      opponentPools: opponent,
    });
    expect(result.feasible).toBe(true);
  });

  it("rejects a champion assigned to both teams", () => {
    const result = evaluateJointFeasibility({
      c9Picks: ["vi"],
      opponentPicks: ["vi"],
      c9Pools: viPools.c9,
      opponentPools: viPools.opponent,
    });
    expect(result.status).toBe("infeasible");
    expect(result.explanation).toMatch(/both teams/);
  });

  it("treats spent and banned champions as unavailable", () => {
    const spent = evaluateJointFeasibility({
      c9Picks: ["maokai"],
      opponentPicks: [],
      c9Pools: disjointPools.c9,
      opponentPools: disjointPools.opponent,
      unavailableChampionIds: ["maokai"],
    });
    const banned = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: disjointPools.c9,
      opponentPools: disjointPools.opponent,
      bannedChampionIds: ["maokai"],
    });
    expect(spent.feasible).toBe(false);
    expect(banned.feasible).toBe(false);
  });

  it("keeps a partial C9 board feasible when a joint completion still exists", () => {
    const result = evaluateJointFeasibility({
      c9Picks: ["maokai"],
      opponentPicks: ["ornn"],
      c9Pools: disjointPools.c9,
      opponentPools: disjointPools.opponent,
    });
    expect(result.status).toBe("jointly-feasible");
  });

  it("lets an opponent pick remove a C9 completion", () => {
    const result = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: ["maokai"],
      c9Pools: disjointPools.c9,
      opponentPools: {
        ...disjointPools.opponent,
        jungle: ["skarner", "maokai"],
      },
    });
    expect(result.status).toBe("infeasible");
    expect(result.explanation).toMatch(/C9|jungle|Maokai|cannot|no /i);
  });

  it("reassigns a flex champion instead of taking the first open role", () => {
    const result = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: {
        top: ["maokai", "ksante"],
        jungle: ["maokai"],
        mid: ["azir"],
        bot: ["jinx"],
        support: ["lulu"],
      },
      opponentPools: disjointPools.opponent,
    });
    expect(result.status).toBe("jointly-feasible");
  });

  it("rejects a champion that cannot fill the remaining roles", () => {
    const result = evaluateJointFeasibility({
      c9Picks: ["azir"],
      opponentPicks: [],
      c9Pools: {
        top: ["ksante"],
        jungle: ["maokai"],
        mid: ["azir"],
        bot: ["jinx"],
        support: ["lulu"],
      },
      opponentPools: disjointPools.opponent,
    });
    const blocked = evaluateJointFeasibility({
      c9Picks: ["ornn"],
      opponentPicks: [],
      c9Pools: disjointPools.c9,
      opponentPools: disjointPools.opponent,
    });
    expect(result.feasible).toBe(true);
    expect(blocked.feasible).toBe(false);
  });

  it("reports empty pools as infeasible and missing C9 pools as unknown", () => {
    const empty = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: { top: [], jungle: [], mid: [], bot: [], support: [] },
      opponentPools: disjointPools.opponent,
    });
    const unknown = evaluateJointFeasibility({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: null,
      opponentPools: disjointPools.opponent,
    });
    expect(empty.status).toBe("infeasible");
    expect(unknown.status).toBe("insufficient-information");
    expect(unknown.feasible).toBe(false);
  });
});
