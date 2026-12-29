import { describe, expect, it } from "vitest";
import {
  BO5_TRADEOFF_ALTERNATE_ID,
  BO5_TRADEOFF_CHAMPION_ID,
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
} from "@/lib/data/demo-plan";
import { validateGamePlan } from "@/lib/fearless/locks";
import { assignmentViolations } from "./joint";
import { applyChampionScenario, simulateChampionScenario } from "./simulate";

function scenario(championId: string, replacement = BO5_TRADEOFF_CHAMPION_ID) {
  const pools = bo5TradeoffRolePools();
  return simulateChampionScenario({
    state: createBo5TradeoffPlan(),
    action: "use-now",
    championId,
    c9RolePools: pools.c9,
    opponentRolePools: pools.opponent,
    poolSource: "illustrative-champion-roles",
    replacements: { c9: replacement },
    reserveFuturePicks: true,
  });
}

describe("Bo5 Game 5 demonstration", () => {
  it("compares two role-feasible Game 1 drafts and the Game 5 jungle consequence", () => {
    const state = createBo5TradeoffPlan();
    const pools = bo5TradeoffRolePools();
    for (const game of state.games) {
      expect(validateGamePlan(state, game.gameIndex).filter((issue) => issue.kind !== "incomplete")).toEqual([]);
    }

    const keep = scenario(BO5_TRADEOFF_CHAMPION_ID);
    const alternative = scenario(BO5_TRADEOFF_ALTERNATE_ID);
    const illegal = scenario("renekton");

    for (const result of [keep, alternative]) {
      const game = result.hypotheticalState.games[0];
      const picks = [...game.plannedPicks, ...game.opponentPicks];
      expect(result.projection).toBe("complete");
      expect(result.c9Composition.status).toBe("feasible");
      expect(result.opponentComposition.status).toBe("feasible");
      expect(new Set(picks).size).toBe(10);
      expect(result.joint.reservationStatus).toBe("satisfied");
      expect(result.joint.feasible).toBe(true);
      expect(assignmentViolations({
        c9Pools: pools.c9,
        opponentPools: pools.opponent,
        futureGameIndexes: result.joint.futureGameIndexes,
        unavailableChampionIds: result.spentAfterCurrentGame,
        reservedPicks: result.hypotheticalState.games.flatMap((entry) =>
          entry.gameIndex <= 1
            ? []
            : [
                ...entry.plannedPicks.map((championId) => ({ team: "c9" as const, gameIndex: entry.gameIndex, championId })),
                ...entry.opponentPicks.map((championId) => ({ team: "opponent" as const, gameIndex: entry.gameIndex, championId })),
              ],
        ),
      }, result.joint.assignments)).toEqual([]);
      expect(result.futurePlanConflicts.flatMap((row) => row.added)).toEqual([]);
    }

    expect(illegal.c9Composition.status).toBe("role-infeasible");
    expect(illegal.c9Composition.uncoveredRoles).toContain("jungle");

    const keepJungle = keep.terminalResilience?.roles.find((role) => role.role === "jungle");
    const altJungle = alternative.terminalResilience?.roles.find((role) => role.role === "jungle");
    expect(keepJungle?.options).toEqual(["graves", "kindred"]);
    expect(altJungle?.options).toEqual(["graves", "sejuani"]);
    expect(keepJungle?.contestedChampionIds).toEqual(["graves", "kindred"]);
    expect(altJungle?.contestedChampionIds).toEqual(["graves"]);
    expect(keep.contestedTerminal?.roles.find((role) => role.role === "jungle")?.optionCount).toBe(1);
    expect(alternative.contestedTerminal?.roles.find((role) => role.role === "jungle")?.options).toContain("sejuani");

    const applied = applyChampionScenario({
      state,
      action: "use-now",
      championId: BO5_TRADEOFF_ALTERNATE_ID,
      c9RolePools: pools.c9,
      opponentRolePools: pools.opponent,
      poolSource: "illustrative-champion-roles",
      replacements: { c9: BO5_TRADEOFF_CHAMPION_ID },
      reserveFuturePicks: true,
    });
    expect(applied.applied).toBe(true);
    expect(applied.state.games[0].plannedPicks).toContain(BO5_TRADEOFF_ALTERNATE_ID);
    expect(state.games[0].plannedPicks).toContain(BO5_TRADEOFF_CHAMPION_ID);

    const refused = applyChampionScenario({
      state,
      action: "use-now",
      championId: "renekton",
      c9RolePools: pools.c9,
      opponentRolePools: pools.opponent,
      poolSource: "illustrative-champion-roles",
      replacements: { c9: BO5_TRADEOFF_CHAMPION_ID },
      reserveFuturePicks: true,
    });
    expect(refused.applied).toBe(false);
  });
});
