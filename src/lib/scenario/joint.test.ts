import { describe, expect, it } from "vitest";
import type { CompetitiveRole } from "@/lib/types";
import { COMPETITIVE_ROLES, type RolePools } from "./feasibility";
import { analyzeJointFeasibility, type JointFeasibilityInput } from "./joint";

function pools(partial: Partial<Record<CompetitiveRole, string[]>>): RolePools {
  return {
    top: partial.top ?? [],
    jungle: partial.jungle ?? [],
    mid: partial.mid ?? [],
    bot: partial.bot ?? [],
    support: partial.support ?? [],
  };
}

/** Each role gets its own champions, so role compatibility never binds. */
function disjointRolePools(prefix: string, perRole: number): RolePools {
  return pools(Object.fromEntries(
    COMPETITIVE_ROLES.map((role) => [role, Array.from({ length: perRole }, (_, i) => `${prefix}-${role}-${i}`)]),
  ));
}

function tenShared(): RolePools {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
  return pools({ top: ids, jungle: ids, mid: ids, bot: ids, support: ids });
}

function bruteForce(input: JointFeasibilityInput): { max: number; c9Min: number; c9Max: number } {
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const teams = [
    { team: "c9" as const, pools: input.c9Pools },
    ...(input.opponentPools ? [{ team: "opponent" as const, pools: input.opponentPools }] : []),
  ];
  const slots = input.futureGameIndexes.flatMap((gameIndex) =>
    teams.flatMap(({ team, pools: rolePools }) =>
      COMPETITIVE_ROLES.map((role) => {
        const own = new Set((rolePools[role] ?? []).filter((id) => !unavailable.has(id)));
        for (const pick of input.reservedPicks ?? []) {
          if (unavailable.has(pick.championId)) continue;
          if (pick.team === team && pick.gameIndex === gameIndex) own.add(pick.championId);
          else own.delete(pick.championId);
        }
        return { team, options: Array.from(own) };
      }),
    ),
  );
  let max = 0;
  const c9AtMax: number[] = [];
  const used = new Set<string>();
  function visit(index: number, covered: number, c9Covered: number) {
    if (index === slots.length) {
      if (covered > max) {
        max = covered;
        c9AtMax.length = 0;
      }
      if (covered === max) c9AtMax.push(c9Covered);
      return;
    }
    visit(index + 1, covered, c9Covered);
    for (const id of slots[index].options) {
      if (used.has(id)) continue;
      used.add(id);
      visit(index + 1, covered + 1, c9Covered + (slots[index].team === "c9" ? 1 : 0));
      used.delete(id);
    }
  }
    if (slots.length > 12) throw new Error("brute force fixture is too large");
    visit(0, 0, 0);
  return { max, c9Min: Math.min(...c9AtMax), c9Max: Math.max(...c9AtMax) };
}

describe("joint two-team feasibility", () => {
  it("cannot cover 20 slots when both teams share the same ten champions", () => {
    const result = analyzeJointFeasibility({
      c9Pools: tenShared(),
      opponentPools: tenShared(),
      futureGameIndexes: [4, 5],
    });
    expect(result.c9Independent).toBe(10);
    expect(result.opponentIndependent).toBe(10);
    expect(result.maxCoveredSlots).toBe(10);
    expect(result.totalSlots).toBe(20);
    expect(result.feasible).toBe(false);
    expect(result.c9.min).toBe(0);
    expect(result.c9.max).toBe(10);
    expect(result.explanations.join(" ")).toMatch(/compete for the same champions/);
  });

  it("covers every slot when the pools do not overlap and roles allow it", () => {
    const result = analyzeJointFeasibility({
      c9Pools: disjointRolePools("c9", 2),
      opponentPools: disjointRolePools("opp", 2),
      futureGameIndexes: [4, 5],
    });
    expect(result.maxCoveredSlots).toBe(20);
    expect(result.feasible).toBe(true);
  });

  it("treats one shared champion as a single global resource", () => {
    const c9 = disjointRolePools("c9", 2);
    const opponent = disjointRolePools("opp", 2);
    const result = analyzeJointFeasibility({
      c9Pools: { ...c9, top: [...c9.top, "shared"] },
      opponentPools: { ...opponent, top: [...opponent.top, "shared"] },
      futureGameIndexes: [5],
    });
    expect(result.contestedChampionIds).toContain("shared");
    expect(result.assignments.filter((row) => row.championId === "shared").length).toBeLessThanOrEqual(1);
    expect(result.maxCoveredSlots).toBe(10);
  });

  it("reassigns flexible champions instead of double-counting them", () => {
    const flex = pools({ top: ["flex"], jungle: ["flex"], mid: ["m"], bot: ["b"], support: ["s"] });
    const result = analyzeJointFeasibility({
      c9Pools: flex,
      opponentPools: pools({ top: ["o-t"], jungle: ["o-j"], mid: ["o-m"], bot: ["o-b"], support: ["o-s"] }),
      futureGameIndexes: [5],
    });
    expect(result.c9Independent).toBe(4);
    expect(result.maxCoveredSlots).toBe(9);
  });

  it("finds a matching that a greedy first choice would miss", () => {
    const result = analyzeJointFeasibility({
      c9Pools: pools({ top: ["a", "b"], jungle: ["a"], mid: ["m"], bot: ["bot"], support: ["sup"] }),
      opponentPools: pools({ top: ["oa"], jungle: ["ob"], mid: ["om"], bot: ["obot"], support: ["osup"] }),
      futureGameIndexes: [5],
    });
    expect(result.maxCoveredSlots).toBe(10);
  });

  it("reports infeasible even when raw champion counts look sufficient", () => {
    const narrow = pools({
      top: ["only-top"],
      jungle: ["only-top"],
      mid: ["m1", "m2"],
      bot: ["b1", "b2"],
      support: ["s1", "s2"],
    });
    const result = analyzeJointFeasibility({
      c9Pools: narrow,
      opponentPools: disjointRolePools("opp", 2),
      futureGameIndexes: [4, 5],
    });
    expect(result.c9Independent).toBeLessThan(10);
    expect(result.feasible).toBe(false);
    expect(result.witnesses[0]?.shortage).toBeGreaterThan(0);
  });

  it("loses coverage when a critical champion is consumed, and a substitution can restore it", () => {
    const c9 = pools({ top: ["aatrox", "renekton"], jungle: ["j1", "j2"], mid: ["m1", "m2"], bot: ["b1", "b2"], support: ["s1", "s2"] });
    const opponent = disjointRolePools("opp", 2);
    const before = analyzeJointFeasibility({ c9Pools: c9, opponentPools: opponent, futureGameIndexes: [4, 5] });
    const consumed = analyzeJointFeasibility({
      c9Pools: c9,
      opponentPools: opponent,
      futureGameIndexes: [4, 5],
      unavailableChampionIds: ["aatrox"],
    });
    expect(before.maxCoveredSlots).toBe(20);
    expect(before.criticalChampionIds).toContain("aatrox");
    expect(consumed.maxCoveredSlots).toBe(19);

    const restored = analyzeJointFeasibility({
      c9Pools: { ...c9, top: ["ksante", "renekton"] },
      opponentPools: opponent,
      futureGameIndexes: [4, 5],
      unavailableChampionIds: ["aatrox"],
    });
    expect(restored.maxCoveredSlots).toBe(20);
  });

  it("handles empty pools, unknown roles, spent champions and future bans", () => {
    const empty = analyzeJointFeasibility({
      c9Pools: pools({}),
      opponentPools: pools({}),
      futureGameIndexes: [5],
    });
    expect(empty.maxCoveredSlots).toBe(0);
    expect(empty.feasible).toBe(false);

    const unknown = analyzeJointFeasibility({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: null,
      futureGameIndexes: [5],
    });
    expect(unknown.status).toBe("opponent-unknown");
    expect(unknown.opponent).toBeNull();
    expect(unknown.opponentIndependent).toBeNull();
    expect(unknown.explanations.join(" ")).toMatch(/unknown, not zero/);

    const spent = analyzeJointFeasibility({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: disjointRolePools("opp", 1),
      futureGameIndexes: [5],
      unavailableChampionIds: ["c9-top-0"],
    });
    expect(spent.maxCoveredSlots).toBe(9);

    const reserved = analyzeJointFeasibility({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: disjointRolePools("opp", 1),
      futureGameIndexes: [4, 5],
      reservedPicks: [
        { team: "c9", gameIndex: 4, championId: "c9-top-0" },
        { team: "opponent", gameIndex: 5, championId: "c9-top-0" },
      ],
    });
    expect(reserved.maxCoveredSlots).toBeLessThan(20);
  });

  it("is independent of team order and stable across repeated calls", () => {
    const input: JointFeasibilityInput = {
      c9Pools: tenShared(),
      opponentPools: disjointRolePools("opp", 2),
      futureGameIndexes: [2, 3],
    };
    const first = analyzeJointFeasibility(input);
    const swapped = analyzeJointFeasibility({
      c9Pools: input.opponentPools!,
      opponentPools: input.c9Pools,
      futureGameIndexes: input.futureGameIndexes,
    });
    const again = analyzeJointFeasibility(input);
    expect(swapped.maxCoveredSlots).toBe(first.maxCoveredSlots);
    expect(again).toEqual(first);
  });

  it("covers a complete Bo3 and Bo5 and returns zero slots after the final game", () => {
    const bo3 = analyzeJointFeasibility({
      c9Pools: disjointRolePools("c9", 2),
      opponentPools: disjointRolePools("opp", 2),
      futureGameIndexes: [2, 3],
    });
    const bo5 = analyzeJointFeasibility({
      c9Pools: disjointRolePools("c9", 4),
      opponentPools: disjointRolePools("opp", 4),
      futureGameIndexes: [2, 3, 4, 5],
    });
    const last = analyzeJointFeasibility({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: disjointRolePools("opp", 1),
      futureGameIndexes: [],
    });
    expect(bo3.maxCoveredSlots).toBe(20);
    expect(bo5.maxCoveredSlots).toBe(40);
    expect(last.totalSlots).toBe(0);
    expect(last.feasible).toBe(false);
    expect(last.explanations[0]).toMatch(/No later games/);
  });

  it("matches a brute-force solver on small deterministic and seeded fixtures", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const fixtures: JointFeasibilityInput[] = [
      {
        c9Pools: pools({ top: ["a", "b"], jungle: ["a"], mid: ["c"], bot: ["d"], support: ["e"] }),
        opponentPools: pools({ top: ["b"], jungle: ["c"], mid: ["d"], bot: ["e"], support: ["a"] }),
        futureGameIndexes: [5],
      },
    ];
    for (let n = 0; n < 16; n += 1) {
      const ids = ["a", "b", "c", "d"];
      const make = () => pools(Object.fromEntries(
        COMPETITIVE_ROLES.map((role) => [role, ids.filter(() => random() > 0.35)]),
      ));
      fixtures.push({
        c9Pools: make(),
        opponentPools: make(),
        futureGameIndexes: [5],
        unavailableChampionIds: random() > 0.5 ? ["a"] : [],
      });
    }
    for (const fixture of fixtures) {
      const exact = bruteForce(fixture);
      const result = analyzeJointFeasibility(fixture);
      expect(result.maxCoveredSlots).toBe(exact.max);
      expect(result.c9.min).toBe(exact.c9Min);
      expect(result.c9.max).toBe(exact.c9Max);
      const used = result.assignments.map((row) => row.championId);
      expect(new Set(used).size).toBe(used.length);
    }
  });

  it("finishes a realistic four-game joint problem quickly", () => {
    const c9 = disjointRolePools("c9", 8);
    const opponent = disjointRolePools("opp", 8);
    const started = performance.now();
    const result = analyzeJointFeasibility({
      c9Pools: { ...c9, mid: [...c9.mid, "flex"], jungle: [...c9.jungle, "flex"] },
      opponentPools: { ...opponent, top: [...opponent.top, "flex"] },
      futureGameIndexes: [2, 3, 4, 5],
    });
    const elapsed = performance.now() - started;
    expect(result.totalSlots).toBe(40);
    expect(elapsed).toBeLessThan(250);
  });
});
