import { describe, expect, it } from "vitest";
import { assignRoles } from "./composition";
import { completeJointComposition, type JointCompletionInput } from "./joint-completion";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole } from "@/lib/types";

const small: { c9: RolePools; opponent: RolePools } = {
  c9: {
    top: ["a", "flex"],
    jungle: ["j1", "shared"],
    mid: ["m1", "flex"],
    bot: ["b1"],
    support: ["s1"],
  },
  opponent: {
    top: ["oa", "flex"],
    jungle: ["oj", "shared"],
    mid: ["om"],
    bot: ["ob"],
    support: ["os"],
  },
};

/** Exhaustive role search. It does not call production matching. */
function independentAssignmentExists(picks: readonly string[], pools: RolePools): boolean {
  const used = new Set<CompetitiveRole>();
  function place(index: number): boolean {
    if (index >= picks.length) return true;
    for (const role of COMPETITIVE_ROLES) {
      if (used.has(role) || !(pools[role] ?? []).includes(picks[index])) continue;
      used.add(role);
      if (place(index + 1)) return true;
      used.delete(role);
    }
    return false;
  }
  return place(0);
}

function legal(picks: string[], pools: RolePools, blocked: Set<string>): boolean {
  return picks.length === 5
    && new Set(picks).size === 5
    && picks.every((id) => !blocked.has(id))
    && independentAssignmentExists(picks, pools);
}

function combinations(ids: string[], size: number): string[][] {
  if (size === 0) return [[]];
  const out: string[][] = [];
  for (let index = 0; index <= ids.length - size; index += 1) {
    for (const rest of combinations(ids.slice(index + 1), size - 1)) out.push([ids[index], ...rest]);
  }
  return out;
}

/** Independent reference: enumerate completions. It does not call the production solver. */
function bruteForceExists(input: JointCompletionInput): boolean {
  if (!input.opponentPools) return false;
  const blocked = new Set([...(input.unavailableChampionIds ?? []), ...(input.bannedChampionIds ?? [])]);
  const c9Need = 5 - input.c9Picks.length;
  const oppNeed = 5 - input.opponentPicks.length;
  const c9Live = Array.from(new Set(Object.values(input.c9Pools).flat())).filter((id) => !blocked.has(id) && !input.c9Picks.includes(id) && !input.opponentPicks.includes(id));
  const oppLive = Array.from(new Set(Object.values(input.opponentPools).flat())).filter((id) => !blocked.has(id) && !input.c9Picks.includes(id) && !input.opponentPicks.includes(id));
  for (const c9Add of combinations(c9Live, c9Need)) {
    const c9 = [...input.c9Picks, ...c9Add];
    if (!legal(c9, input.c9Pools, blocked)) continue;
    const taken = new Set(c9);
    for (const oppAdd of combinations(oppLive.filter((id) => !taken.has(id)), oppNeed)) {
      const opponent = [...input.opponentPicks, ...oppAdd];
      if (legal(opponent, input.opponentPools, blocked) && opponent.every((id) => !taken.has(id))) return true;
    }
  }
  return c9Need === 0 && oppNeed === 0 && legal([...input.c9Picks], input.c9Pools, blocked) && legal([...input.opponentPicks], input.opponentPools, blocked);
}

describe("joint constrained completion", () => {
  it("preserves an opponent Graves selection", () => {
    const result = completeJointComposition({
      c9Picks: [],
      opponentPicks: ["shared"],
      c9Pools: small.c9,
      opponentPools: small.opponent,
    });
    expect(result.status).toBe("completed");
    if (result.status === "conflict") return;
    expect(result.opponentPicks[0]).toBe("shared");
    expect(result.c9Picks).not.toContain("shared");
  });

  it("preserves a C9 selection of the shared champion", () => {
    const result = completeJointComposition({
      c9Picks: ["shared"],
      opponentPicks: [],
      c9Pools: small.c9,
      opponentPools: small.opponent,
    });
    expect(result.status).not.toBe("conflict");
    if (result.status === "conflict") return;
    expect(result.c9Picks).toContain("shared");
    expect(result.opponentPicks).not.toContain("shared");
  });

  it("finds a joint completion when a greedy first choice would block the opponent", () => {
    const c9: RolePools = {
      top: ["flex", "a"],
      jungle: ["only"],
      mid: ["m"],
      bot: ["b"],
      support: ["s"],
    };
    const opponent: RolePools = {
      top: ["flex"],
      jungle: ["oj"],
      mid: ["om"],
      bot: ["ob"],
      support: ["os"],
    };
    const input = { c9Picks: [], opponentPicks: [], c9Pools: c9, opponentPools: opponent };
    expect(bruteForceExists(input)).toBe(true);
    const result = completeJointComposition(input);
    expect(result.status).toBe("completed");
    if (result.status === "conflict") return;
    expect(result.c9Picks).toContain("a");
    expect(result.c9Picks).not.toContain("flex");
    expect(result.opponentPicks).toContain("flex");
    expect(assignRoles(result.c9Picks, c9)).toHaveLength(5);
    expect(assignRoles(result.opponentPicks, opponent)).toHaveLength(5);
  });

  it("is idempotent and deterministic", () => {
    const input = { c9Picks: ["j1"], opponentPicks: ["oj"], c9Pools: small.c9, opponentPools: small.opponent };
    const first = completeJointComposition(input);
    const second = completeJointComposition(input);
    expect(first).toEqual(second);
    expect(first.status).toBe("completed");
    if (first.status === "conflict") return;
    const again = completeJointComposition({ ...input, c9Picks: first.c9Picks, opponentPicks: first.opponentPicks });
    expect(again.status).toBe("unchanged");
    if (again.status === "conflict") return;
    expect(again.c9Picks).toEqual(first.c9Picks);
    expect(again.opponentPicks).toEqual(first.opponentPicks);
  });

  it("rejects spent, banned, and conflicting mandatory selections without inventing a replacement", () => {
    expect(completeJointComposition({
      c9Picks: ["j1"],
      opponentPicks: [],
      c9Pools: small.c9,
      opponentPools: small.opponent,
      unavailableChampionIds: ["j1"],
    }).status).toBe("conflict");
    expect(completeJointComposition({
      c9Picks: [],
      opponentPicks: ["oj"],
      c9Pools: small.c9,
      opponentPools: small.opponent,
      bannedChampionIds: ["oj"],
    }).status).toBe("conflict");
    expect(completeJointComposition({
      c9Picks: ["shared"],
      opponentPicks: ["shared"],
      c9Pools: small.c9,
      opponentPools: small.opponent,
    }).status).toBe("conflict");
  });

  it("does not replace an off-meta selection", () => {
    const result = completeJointComposition({
      c9Picks: ["offmeta"],
      opponentPicks: [],
      c9Pools: small.c9,
      opponentPools: small.opponent,
    });
    expect(result.status).toBe("conflict");
    expect(result.c9Picks).toEqual(["offmeta"]);
  });

  it("matches an independent brute-force reference on small pools", () => {
    const cases: JointCompletionInput[] = [
      { c9Picks: [], opponentPicks: [], c9Pools: small.c9, opponentPools: small.opponent },
      { c9Picks: ["j1"], opponentPicks: ["shared"], c9Pools: small.c9, opponentPools: small.opponent },
      { c9Picks: ["flex"], opponentPicks: ["oj"], c9Pools: small.c9, opponentPools: small.opponent },
      { c9Picks: ["a", "j1", "m1", "b1"], opponentPicks: ["oa", "oj", "om", "ob"], c9Pools: small.c9, opponentPools: small.opponent },
      { c9Picks: [], opponentPicks: [], c9Pools: small.c9, opponentPools: small.opponent, bannedChampionIds: ["shared"] },
      { c9Picks: [], opponentPicks: [], c9Pools: small.c9, opponentPools: small.opponent, unavailableChampionIds: ["j1", "oj"] },
    ];
    for (const input of cases) {
      const exists = bruteForceExists(input);
      const result = completeJointComposition(input);
      expect(result.status === "conflict").toBe(!exists);
      if (result.status === "conflict") continue;
      expect(result.c9Picks.slice(0, input.c9Picks.length)).toEqual([...input.c9Picks]);
      expect(result.opponentPicks.slice(0, input.opponentPicks.length)).toEqual([...input.opponentPicks]);
      expect(new Set([...result.c9Picks, ...result.opponentPicks]).size).toBe(10);
    }
  });

  it("agrees with brute force on randomized partial boards", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const c9Ids = Array.from(new Set(Object.values(small.c9).flat()));
    for (let round = 0; round < 2000; round += 1) {
      const c9Picks = random() > 0.45 ? [c9Ids[Math.floor(random() * c9Ids.length)]] : [];
      const opponentPicks = random() > 0.55 ? [Array.from(new Set(Object.values(small.opponent).flat()))[Math.floor(random() * 6)]].filter(Boolean) : [];
      const banned = random() > 0.8 ? [c9Ids[Math.floor(random() * c9Ids.length)]] : [];
      const input = {
        c9Picks: c9Picks.filter((id) => !opponentPicks.includes(id) && !banned.includes(id)),
        opponentPicks: opponentPicks.filter((id) => !banned.includes(id)),
        c9Pools: small.c9,
        opponentPools: small.opponent,
        bannedChampionIds: banned,
      };
      const exists = bruteForceExists(input);
      const result = completeJointComposition(input);
      expect(result.status === "conflict").toBe(!exists);
      if (result.status === "conflict") continue;
      expect(result.c9Picks.slice(0, input.c9Picks.length)).toEqual(input.c9Picks);
      expect(result.opponentPicks.slice(0, input.opponentPicks.length)).toEqual(input.opponentPicks);
      expect(assignRoles(result.c9Picks, small.c9)).toHaveLength(5);
      expect(assignRoles(result.opponentPicks, small.opponent)).toHaveLength(5);
    }
  });

  it("completes both teams when each already has four selections", () => {
    const input = {
      c9Picks: ["a", "j1", "m1", "b1"],
      opponentPicks: ["oa", "oj", "om", "ob"],
      c9Pools: small.c9,
      opponentPools: small.opponent,
    };
    const result = completeJointComposition(input);
    expect(result.status).toBe("completed");
    if (result.status === "conflict") return;
    expect(result.c9Picks.slice(0, 4)).toEqual(input.c9Picks);
    expect(result.opponentPicks.slice(0, 4)).toEqual(input.opponentPicks);
    expect(result.c9Picks).toHaveLength(5);
    expect(result.opponentPicks).toHaveLength(5);
  });

  it("reassigns a flexible existing champion instead of rejecting a legal completion", () => {
    const input: JointCompletionInput = {
      c9Picks: ["ksante", "maokai", "azir", "jinx"],
      opponentPicks: ["ornn", "skarner", "ahri", "varus", "rell"],
      c9Pools: {
        top: ["ksante"],
        jungle: ["maokai", "vi"],
        mid: ["azir"],
        bot: ["jinx"],
        support: ["maokai"],
      },
      opponentPools: {
        top: ["ornn"],
        jungle: ["skarner"],
        mid: ["ahri"],
        bot: ["varus"],
        support: ["rell"],
      },
    };
    const result = completeJointComposition(input);
    expect(result.status).toBe("completed");
    if (result.status === "conflict") return;
    expect(result.c9Picks.slice(0, 4)).toEqual(input.c9Picks);
    expect(result.c9Picks).toContain("vi");
    expect(result.c9Assignments).toEqual([
      { role: "top", championId: "ksante" },
      { role: "jungle", championId: "vi" },
      { role: "mid", championId: "azir" },
      { role: "bot", championId: "jinx" },
      { role: "support", championId: "maokai" },
    ]);
  });

  it("agrees with brute force across champion-order and role-list permutations", () => {
    const reversed = {
      c9: {
        top: [...small.c9.top].reverse(),
        jungle: [...small.c9.jungle].reverse(),
        mid: [...small.c9.mid].reverse(),
        bot: [...small.c9.bot].reverse(),
        support: [...small.c9.support].reverse(),
      },
      opponent: {
        top: [...small.opponent.top].reverse(),
        jungle: [...small.opponent.jungle].reverse(),
        mid: [...small.opponent.mid].reverse(),
        bot: [...small.opponent.bot].reverse(),
        support: [...small.opponent.support].reverse(),
      },
    };
    const input = { c9Picks: ["flex"], opponentPicks: ["oj"], c9Pools: reversed.c9, opponentPools: reversed.opponent };
    const exists = bruteForceExists(input);
    const result = completeJointComposition(input);
    expect(result.status === "conflict").toBe(!exists);
    if (result.status === "conflict") return;
    expect(assignRoles(result.c9Picks, reversed.c9)).toHaveLength(5);
    expect(assignRoles(result.opponentPicks, reversed.opponent)).toHaveLength(5);
  });

  it("keeps an explicitly locked role assignment", () => {
    const result = completeJointComposition({
      c9Picks: ["flex"],
      opponentPicks: ["oj"],
      c9Pools: small.c9,
      opponentPools: small.opponent,
      c9LockedAssignments: [{ championId: "flex", role: "mid" }],
    });
    expect(result.status).not.toBe("conflict");
    if (result.status === "conflict") return;
    expect(result.c9Assignments).toContainEqual({ role: "mid", championId: "flex" });
  });

  it("treats a lock on an unpicked champion as a mandatory selection", () => {
    const result = completeJointComposition({
      c9Picks: ["a"],
      opponentPicks: ["oj"],
      c9Pools: small.c9,
      opponentPools: small.opponent,
      c9LockedAssignments: [{ championId: "flex", role: "mid" }],
    });
    expect(result.status).not.toBe("conflict");
    if (result.status === "conflict") return;
    expect(result.c9Picks).toContain("flex");
    expect(result.c9Assignments).toContainEqual({ role: "mid", championId: "flex" });
  });

  it("rejects a lock whose champion is unavailable", () => {
    const result = completeJointComposition({
      c9Picks: ["a"],
      opponentPicks: ["oj"],
      c9Pools: small.c9,
      opponentPools: small.opponent,
      unavailableChampionIds: ["flex"],
      c9LockedAssignments: [{ championId: "flex", role: "mid" }],
    });
    expect(result.status).toBe("conflict");
  });

  it("reports a structured conflict when no completion remains", () => {
    const result = completeJointComposition({
      c9Picks: [],
      opponentPicks: [],
      c9Pools: small.c9,
      opponentPools: small.opponent,
      unavailableChampionIds: ["j1", "shared", "oj"],
    });
    expect(result.status).toBe("conflict");
    if (result.status !== "conflict") return;
    expect(result.c9Picks).toEqual([]);
    expect(result.explanation.length).toBeGreaterThan(0);
    expect(result.conflicts.some((conflict) => conflict.team === "c9" || conflict.team === "both")).toBe(true);
  });
});
