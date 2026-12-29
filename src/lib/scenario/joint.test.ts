import { describe, expect, it } from "vitest";
import type { CompetitiveRole } from "@/lib/types";
import { COMPETITIVE_ROLES, type RolePools } from "./feasibility";
import { analyzeJointFeasibility, assignmentViolations, type JointFeasibilityInput } from "./joint";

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

const gnarFixture = pools({
  top: ["ksante", "gnar"],
  jungle: ["vi", "maokai"],
  mid: ["azir", "ahri"],
  bot: ["jinx", "varus"],
  support: [],
});

/**
 * Independent reference solver. It does not import the production graph builder.
 * Reservations restrict eligibility and, when legal, must be present in a counted assignment.
 */
function bruteForce(input: JointFeasibilityInput): {
  max: number;
  c9Min: number;
  c9Max: number;
  reservationsSatisfied: boolean;
} {
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const teams = [
    { team: "c9" as const, rolePools: input.c9Pools },
    ...(input.opponentPools ? [{ team: "opponent" as const, rolePools: input.opponentPools }] : []),
  ];
  const slots = input.futureGameIndexes.flatMap((gameIndex) =>
    teams.flatMap(({ team, rolePools }) =>
      COMPETITIVE_ROLES.map((role) => {
        const options = (rolePools[role] ?? []).filter((championId) => {
          if (!championId || unavailable.has(championId)) return false;
          if ((input.gameBans ?? []).some((ban) => ban.gameIndex === gameIndex && ban.championId === championId)) return false;
          for (const pick of input.reservedPicks ?? []) {
            if (pick.championId !== championId) continue;
            if (pick.team !== team || pick.gameIndex !== gameIndex) return false;
          }
          return true;
        });
        return { team, gameIndex, role, options: Array.from(new Set(options)) };
      }),
    ),
  );
  if (slots.length > 12) throw new Error("brute force fixture is too large");

  const reservations = input.reservedPicks ?? [];
  const structurallyImpossible = reservations.some((pick, index) => {
    if (!input.futureGameIndexes.includes(pick.gameIndex) || unavailable.has(pick.championId)) return true;
    if ((input.gameBans ?? []).some((ban) => ban.gameIndex === pick.gameIndex && ban.championId === pick.championId)) return true;
    const rolePools = pick.team === "c9" ? input.c9Pools : input.opponentPools;
    if (!rolePools || !COMPETITIVE_ROLES.some((role) => (rolePools[role] ?? []).includes(pick.championId))) return true;
    return reservations.some((other, otherIndex) => otherIndex !== index && other.championId === pick.championId);
  });

  let maxAny = 0;
  let maxReserved = -1;
  const c9Any: number[] = [];
  const c9Reserved: number[] = [];
  const used = new Set<string>();
  const placed = new Map<string, { team: string; gameIndex: number }>();

  function record(covered: number, c9Covered: number, reservedOk: boolean) {
    if (covered > maxAny) {
      maxAny = covered;
      c9Any.length = 0;
    }
    if (covered === maxAny) c9Any.push(c9Covered);
    if (!reservedOk) return;
    if (covered > maxReserved) {
      maxReserved = covered;
      c9Reserved.length = 0;
    }
    if (covered === maxReserved) c9Reserved.push(c9Covered);
  }

  function visit(index: number, covered: number, c9Covered: number) {
    if (index === slots.length) {
      const reservedOk = !structurallyImpossible && reservations.every((pick) => {
        const row = placed.get(pick.championId);
        return row?.team === pick.team && row.gameIndex === pick.gameIndex;
      });
      record(covered, c9Covered, reservations.length === 0 || reservedOk);
      return;
    }
    visit(index + 1, covered, c9Covered);
    for (const id of slots[index].options) {
      if (used.has(id)) continue;
      used.add(id);
      placed.set(id, { team: slots[index].team, gameIndex: slots[index].gameIndex });
      visit(index + 1, covered + 1, c9Covered + (slots[index].team === "c9" ? 1 : 0));
      placed.delete(id);
      used.delete(id);
    }
  }
  visit(0, 0, 0);

  const reservationsSatisfied = reservations.length === 0 || maxReserved >= 0;
  const useReserved = reservations.length > 0 && reservationsSatisfied;
  const scores = useReserved ? c9Reserved : c9Any;
  return {
    max: useReserved ? maxReserved : maxAny,
    c9Min: Math.min(...scores),
    c9Max: Math.max(...scores),
    reservationsSatisfied: reservations.length === 0 || reservationsSatisfied,
  };
}

function expectLegal(input: JointFeasibilityInput) {
  const result = analyzeJointFeasibility(input);
  const enforce = result.reservationStatus === "satisfied";
  expect(assignmentViolations(input, result.assignments, enforce)).toEqual([]);
  expect(result.assignments).toHaveLength(result.c9.coveredInExample + (result.opponent?.coveredInExample ?? 0));
  expect(new Set(result.assignments.map((row) => row.championId)).size).toBe(result.assignments.length);
  if (result.reservationStatus !== "infeasible") {
    expect(result.assignments.length).toBeLessThanOrEqual(result.maxCoveredSlots);
  }
  return result;
}

describe("joint two-team feasibility", () => {
  it("cannot cover 20 slots when both teams share the same ten champions", () => {
    const result = expectLegal({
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
    const result = expectLegal({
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
    const result = expectLegal({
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
    const result = expectLegal({
      c9Pools: flex,
      opponentPools: pools({ top: ["o-t"], jungle: ["o-j"], mid: ["o-m"], bot: ["o-b"], support: ["o-s"] }),
      futureGameIndexes: [5],
    });
    expect(result.c9Independent).toBe(4);
    expect(result.maxCoveredSlots).toBe(9);
  });

  it("finds a matching that a greedy first choice would miss", () => {
    const result = expectLegal({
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
    const result = expectLegal({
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
    const before = expectLegal({ c9Pools: c9, opponentPools: opponent, futureGameIndexes: [4, 5] });
    const consumed = expectLegal({
      c9Pools: c9,
      opponentPools: opponent,
      futureGameIndexes: [4, 5],
      unavailableChampionIds: ["aatrox"],
    });
    expect(before.maxCoveredSlots).toBe(20);
    expect(before.criticalChampionIds).toContain("aatrox");
    expect(consumed.maxCoveredSlots).toBe(19);

    const restored = expectLegal({
      c9Pools: { ...c9, top: ["ksante", "renekton"] },
      opponentPools: opponent,
      futureGameIndexes: [4, 5],
      unavailableChampionIds: ["aatrox"],
    });
    expect(restored.maxCoveredSlots).toBe(20);
  });

  it("handles empty pools, unknown roles, spent champions and future bans", () => {
    const empty = expectLegal({
      c9Pools: pools({}),
      opponentPools: pools({}),
      futureGameIndexes: [5],
    });
    expect(empty.maxCoveredSlots).toBe(0);
    expect(empty.feasible).toBe(false);

    const unknown = expectLegal({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: null,
      futureGameIndexes: [5],
    });
    expect(unknown.status).toBe("opponent-unknown");
    expect(unknown.opponent).toBeNull();
    expect(unknown.opponentIndependent).toBeNull();
    expect(unknown.explanations.join(" ")).toMatch(/unknown, not zero/);

    const spent = expectLegal({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: disjointRolePools("opp", 1),
      futureGameIndexes: [5],
      unavailableChampionIds: ["c9-top-0"],
    });
    expect(spent.maxCoveredSlots).toBe(9);

    const reserved = expectLegal({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: disjointRolePools("opp", 1),
      futureGameIndexes: [4, 5],
      reservedPicks: [
        { team: "c9", gameIndex: 4, championId: "c9-top-0" },
        { team: "opponent", gameIndex: 5, championId: "c9-top-0" },
      ],
    });
    expect(reserved.reservationStatus).toBe("infeasible");
    expect(reserved.reservationIssues.some((issue) => issue.kind === "cross-team")).toBe(true);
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
    const bo3 = expectLegal({
      c9Pools: disjointRolePools("c9", 2),
      opponentPools: disjointRolePools("opp", 2),
      futureGameIndexes: [2, 3],
    });
    const bo5 = expectLegal({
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
    expect(bo5.assignments).toHaveLength(40);
    expect(last.totalSlots).toBe(0);
    expect(last.feasible).toBe(false);
    expect(last.explanations[0]).toMatch(/No later games/);
  });

  it("does not let a reserved top champion fill an empty support role", () => {
    const open = expectLegal({ c9Pools: gnarFixture, opponentPools: null, futureGameIndexes: [2] });
    const reservedInput: JointFeasibilityInput = {
      c9Pools: gnarFixture,
      opponentPools: null,
      futureGameIndexes: [2],
      reservedPicks: [{ team: "c9", gameIndex: 2, championId: "gnar" }],
    };
    const reserved = expectLegal(reservedInput);
    expect(open.maxCoveredSlots).toBe(4);
    expect(reserved.maxCoveredSlots).toBe(4);
    expect(reserved.reservationStatus).toBe("satisfied");
    expect(reserved.assignments.some((row) => row.championId === "gnar" && row.role === "support")).toBe(false);
    expect(reserved.assignments.some((row) => row.championId === "gnar" && row.role === "top" && row.gameIndex === 2)).toBe(true);
  });

  it("reports reservation conflicts instead of inventing compatibility", () => {
    const outside = expectLegal({
      c9Pools: gnarFixture,
      opponentPools: null,
      futureGameIndexes: [2],
      reservedPicks: [{ team: "c9", gameIndex: 2, championId: "thresh" }],
    });
    expect(outside.reservationStatus).toBe("infeasible");
    expect(outside.reservationIssues.some((issue) => issue.kind === "incompatible-pool")).toBe(true);
    expect(outside.assignments.some((row) => row.championId === "thresh")).toBe(false);

    const flex = pools({ top: ["jayce"], jungle: ["jayce"], mid: ["azir"], bot: ["jinx"], support: ["rakan"] });
    const restricted = expectLegal({
      c9Pools: flex,
      opponentPools: null,
      futureGameIndexes: [2],
      reservedPicks: [{ team: "c9", gameIndex: 2, championId: "jayce" }],
    });
    const jayce = restricted.assignments.find((row) => row.championId === "jayce");
    expect(jayce?.role === "top" || jayce?.role === "jungle").toBe(true);

    const exclusive = expectLegal({
      c9Pools: pools({ top: ["gnar", "ksante"], jungle: ["vi"], mid: ["azir"], bot: ["jinx"], support: ["rakan"] }),
      opponentPools: null,
      futureGameIndexes: [2],
      reservedPicks: [
        { team: "c9", gameIndex: 2, championId: "gnar" },
        { team: "c9", gameIndex: 2, championId: "ksante" },
      ],
    });
    expect(exclusive.reservationStatus).toBe("infeasible");
    expect(exclusive.reservationIssues.some((issue) => issue.kind === "unassignable")).toBe(true);

    const crossGame = expectLegal({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: disjointRolePools("opp", 1),
      futureGameIndexes: [2, 3],
      reservedPicks: [
        { team: "c9", gameIndex: 2, championId: "c9-top-0" },
        { team: "c9", gameIndex: 3, championId: "c9-top-0" },
      ],
    });
    expect(crossGame.reservationIssues.some((issue) => issue.kind === "multi-game")).toBe(true);

    const spent = expectLegal({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: null,
      futureGameIndexes: [2],
      unavailableChampionIds: ["c9-top-0"],
      reservedPicks: [{ team: "c9", gameIndex: 2, championId: "c9-top-0" }],
    });
    expect(spent.reservationIssues.some((issue) => issue.kind === "spent")).toBe(true);

    const banned = expectLegal({
      c9Pools: disjointRolePools("c9", 1),
      opponentPools: null,
      futureGameIndexes: [2],
      gameBans: [{ gameIndex: 2, championId: "c9-mid-0" }],
      reservedPicks: [{ team: "c9", gameIndex: 2, championId: "c9-mid-0" }],
    });
    expect(banned.reservationIssues.some((issue) => issue.kind === "banned")).toBe(true);
    expect(banned.assignments.some((row) => row.championId === "c9-mid-0")).toBe(false);
  });

  it("lets a legal reservation change the matching and keeps optional plans from reducing coverage", () => {
    const rolePools = pools({
      top: ["flex", "top-only"],
      jungle: ["flex"],
      mid: ["mid"],
      bot: ["bot"],
      support: ["sup"],
    });
    const open = expectLegal({ c9Pools: rolePools, opponentPools: null, futureGameIndexes: [2, 3] });
    const forced = expectLegal({
      c9Pools: rolePools,
      opponentPools: null,
      futureGameIndexes: [2, 3],
      reservedPicks: [{ team: "c9", gameIndex: 2, championId: "flex" }],
    });
    expect(forced.reservationStatus).toBe("satisfied");
    expect(forced.assignments.find((row) => row.championId === "flex")?.gameIndex).toBe(2);
    expect(forced.maxCoveredSlots).toBeLessThanOrEqual(open.maxCoveredSlots);

    const impossible = expectLegal({
      c9Pools: pools({ top: ["only"], jungle: ["only"], mid: [], bot: [], support: [] }),
      opponentPools: null,
      futureGameIndexes: [2],
      reservedPicks: [
        { team: "c9", gameIndex: 2, championId: "only" },
      ],
    });
    expect(impossible.maxCoveredSlots).toBe(1);

    const optional = analyzeJointFeasibility({
      c9Pools: rolePools,
      opponentPools: null,
      futureGameIndexes: [2, 3],
    });
    expect(optional.maxCoveredSlots).toBe(open.maxCoveredSlots);
    expect(optional.reservationStatus).toBe("none");
  });

  it("reports identical and disjoint pool capacity, team bounds, and unknown opponents", () => {
    const identical = expectLegal({
      c9Pools: tenShared(),
      opponentPools: tenShared(),
      futureGameIndexes: [4, 5],
    });
    expect(identical.maxCoveredSlots).toBe(10);
    expect(identical.totalSlots).toBe(20);

    const disjoint = expectLegal({
      c9Pools: disjointRolePools("c9", 2),
      opponentPools: disjointRolePools("opp", 2),
      futureGameIndexes: [2, 3],
    });
    expect(disjoint.maxCoveredSlots).toBe(20);
    expect(disjoint.c9.min).toBe(10);
    expect(disjoint.c9.max).toBe(10);

    const unknown = expectLegal({
      c9Pools: gnarFixture,
      opponentPools: null,
      futureGameIndexes: [2],
    });
    expect(unknown.status).toBe("opponent-unknown");
    expect(unknown.maxCoveredSlots).toBe(4);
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
      {
        c9Pools: gnarFixture,
        opponentPools: pools({ top: ["ornn"], jungle: ["maokai"], mid: ["ahri"], bot: ["varus"], support: ["rell"] }),
        futureGameIndexes: [5],
        reservedPicks: [{ team: "c9", gameIndex: 5, championId: "gnar" }],
      },
    ];
    for (let n = 0; n < 48; n += 1) {
      const ids = ["a", "b", "c", "d", "e"];
      const make = () => pools(Object.fromEntries(
        COMPETITIVE_ROLES.map((role) => [role, ids.filter(() => random() > 0.4)]),
      ));
      const reserved = random() > 0.45
        ? [{ team: (random() > 0.5 ? "c9" : "opponent") as "c9" | "opponent", gameIndex: 5, championId: ids[Math.floor(random() * ids.length)] }]
        : [];
      if (random() > 0.8) {
        reserved.push({ team: "opponent", gameIndex: 5, championId: reserved[0]?.championId ?? "a" });
      }
      fixtures.push({
        c9Pools: make(),
        opponentPools: make(),
        futureGameIndexes: [5],
        unavailableChampionIds: random() > 0.6 ? [ids[Math.floor(random() * ids.length)]] : [],
        reservedPicks: reserved,
        gameBans: random() > 0.7 ? [{ gameIndex: 5, championId: ids[Math.floor(random() * ids.length)] }] : [],
      });
    }
    let compared = 0;
    for (const fixture of fixtures) {
      const exact = bruteForce(fixture);
      const result = expectLegal(fixture);
      expect(result.maxCoveredSlots, JSON.stringify(fixture)).toBe(exact.max);
      expect(result.c9.min).toBe(exact.c9Min);
      expect(result.c9.max).toBe(exact.c9Max);
      expect(result.reservationStatus === "infeasible").toBe(!exact.reservationsSatisfied && (fixture.reservedPicks?.length ?? 0) > 0);
      compared += 1;
    }
    expect(compared).toBe(fixtures.length);
  });

  it("rejects a series that looks feasible one game at a time", () => {
    const c9 = pools({
      top: ["c9-top"],
      jungle: ["shared-jungle"],
      mid: ["c9-mid"],
      bot: ["c9-bot"],
      support: ["c9-support"],
    });
    const opponent = pools({
      top: ["opp-top"],
      jungle: ["opp-jungle"],
      mid: ["opp-mid"],
      bot: ["opp-bot"],
      support: ["opp-support"],
    });
    const gameFour = expectLegal({ c9Pools: c9, opponentPools: opponent, futureGameIndexes: [4] });
    const gameFive = expectLegal({ c9Pools: c9, opponentPools: opponent, futureGameIndexes: [5] });
    const series = expectLegal({ c9Pools: c9, opponentPools: opponent, futureGameIndexes: [4, 5] });
    expect(gameFour.feasible).toBe(true);
    expect(gameFive.feasible).toBe(true);
    expect(series.feasible).toBe(false);
    expect(series.maxCoveredSlots).toBeLessThan(series.totalSlots);
  });

  it("finishes a realistic four-game joint problem quickly", () => {
    const c9 = disjointRolePools("c9", 8);
    const opponent = disjointRolePools("opp", 8);
    const started = performance.now();
    const result = expectLegal({
      c9Pools: { ...c9, mid: [...c9.mid, "flex"], jungle: [...c9.jungle, "flex"] },
      opponentPools: { ...opponent, top: [...opponent.top, "flex"] },
      futureGameIndexes: [2, 3, 4, 5],
    });
    const elapsed = performance.now() - started;
    expect(result.totalSlots).toBe(40);
    expect(elapsed).toBeLessThan(250);
  });
});
