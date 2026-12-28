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
  it("compares two legal Game 1 drafts and verifies the Game 5 jungle consequence", () => {
    const state = createBo5TradeoffPlan();
    const pools = bo5TradeoffRolePools();
    for (const game of state.games) {
      expect(validateGamePlan(state, game.gameIndex).filter((issue) => issue.kind !== "incomplete")).toEqual([]);
    }

    const keep = scenario(BO5_TRADEOFF_CHAMPION_ID);
    const candidates = ["renekton", "gwen", "leblanc", "aphelios", "lulu"];
    const searched = candidates.map((championId) => scenario(championId));
    const improved = searched.filter((result) =>
      result.projection === "complete"
      && result.joint.maxCoveredSlots > keep.joint.maxCoveredSlots
      && result.releasedChampionIds.includes(BO5_TRADEOFF_CHAMPION_ID),
    );
    expect(improved.length).toBeGreaterThan(0);

    const alternative = scenario(BO5_TRADEOFF_ALTERNATE_ID);
    for (const result of [keep, alternative]) {
      const game = result.hypotheticalState.games[0];
      const picks = [...game.plannedPicks, ...game.opponentPicks];
      expect(result.projection).toBe("complete");
      expect(game.plannedPicks).toHaveLength(5);
      expect(game.opponentPicks).toHaveLength(5);
      expect(new Set(picks).size).toBe(10);
      expect(result.joint.reservationStatus).toBe("satisfied");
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

    expect(alternative.releasedChampionIds).toContain(BO5_TRADEOFF_CHAMPION_ID);
    expect(alternative.hypotheticalState.games[0].plannedPicks).toContain(BO5_TRADEOFF_ALTERNATE_ID);
    expect(alternative.hypotheticalState.games[0].plannedPicks).not.toContain(BO5_TRADEOFF_CHAMPION_ID);

    const keepJungle = keep.joint.terminalGame?.roles.find((role) => role.team === "c9" && role.role === "jungle");
    const altJungle = alternative.joint.terminalGame?.roles.find((role) => role.team === "c9" && role.role === "jungle");
    expect(keepJungle?.coverableInSomeMaximum).toBe(false);
    expect(altJungle?.coverableInSomeMaximum).toBe(true);
    expect(alternative.joint.maxCoveredSlots).toBeGreaterThan(keep.joint.maxCoveredSlots);
    expect(keep.joint.maxCoveredSlots).toBe(keep.joint.assignments.length);

    const otherChampion = scenario("gwen");
    expect(otherChampion.joint.maxCoveredSlots).not.toBe(keep.joint.maxCoveredSlots);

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

    const reset = scenario(BO5_TRADEOFF_CHAMPION_ID);
    expect(reset.joint.maxCoveredSlots).toBe(keep.joint.maxCoveredSlots);
    expect(reset.hypotheticalState.games[0].plannedPicks).toEqual(keep.hypotheticalState.games[0].plannedPicks);
  });
});
