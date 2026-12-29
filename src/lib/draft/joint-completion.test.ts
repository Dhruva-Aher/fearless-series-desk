import { describe, expect, it } from "vitest";
import { assignRoles } from "./composition";
import { completeJointComposition, type JointCompletionInput } from "./joint-completion";
import type { RolePools } from "@/lib/scenario/feasibility";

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

function legal(picks: string[], pools: RolePools, blocked: Set<string>): boolean {
  return picks.length === 5
    && new Set(picks).size === 5
    && picks.every((id) => !blocked.has(id))
    && assignRoles(picks, pools).length === 5;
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
    for (let round = 0; round < 20; round += 1) {
      const c9Picks = random() > 0.5 ? [c9Ids[Math.floor(random() * c9Ids.length)]] : [];
      const input = { c9Picks, opponentPicks: [] as string[], c9Pools: small.c9, opponentPools: small.opponent };
      const exists = bruteForceExists(input);
      const result = completeJointComposition(input);
      expect(result.status === "conflict").toBe(!exists);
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
