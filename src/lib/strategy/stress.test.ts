import { describe, expect, it } from "vitest";
import { createBo5TradeoffPlan, bo5TradeoffRolePools } from "@/lib/data/demo-plan";
import { lockGame } from "@/lib/fearless/locks";
import { applyDisruptionForPreview, evaluatePlanFeasibility, previewRepair, stressTestPlan } from "./stress";

function lockedExercise() {
  const pools = bo5TradeoffRolePools();
  let state = createBo5TradeoffPlan();
  for (const gameIndex of [1, 2, 3, 4] as const) {
    state = lockGame(state, gameIndex, { c9Pools: pools.c9, opponentPools: pools.opponent });
  }
  return { state, pools };
}

describe("series stress test", () => {
  it("finds a legal opponent disruption that breaks a prepared Game 5 plan", () => {
    const { state, pools } = lockedExercise();
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    expect(evaluatePlanFeasibility(prepared, pools).feasible).toBe(true);
    const banned = applyDisruptionForPreview(prepared, { kind: "ban", championId: "lulu", gameIndex: 5 });
    expect(banned).not.toBeNull();
    expect(evaluatePlanFeasibility(banned!, pools).feasible).toBe(false);

    const result = stressTestPlan(prepared, pools, 1);
    expect(result.status).toBe("breaks-after-tested-actions");
    expect(result.minimumBreakingBudget).toBe(1);
    expect(result.breakingDisruptions.length).toBe(1);
    expect(result.breakingDisruptionCount).toBeGreaterThan(0);
    expect(result.witness?.explanation.length).toBeGreaterThan(0);
    expect(result.searchCoverage).toMatch(/not a win probability|scenario count/);
    expect(result.explanation).not.toMatch(/win probability/i);
    expect(result.testedDisruptions).toBeGreaterThan(result.survivedDisruptions);
    const repair = result.repairs.find((item) => item.survivesSameDisruption);
    expect(repair).toBeTruthy();
    const preview = previewRepair(prepared, repair!);
    expect(preview.games.find((game) => game.gameIndex === 1)?.plannedPicks).toEqual(
      prepared.games.find((game) => game.gameIndex === 1)?.plannedPicks,
    );
    const disrupted = applyDisruptionForPreview(preview, result.breakingDisruptions[0]);
    expect(disrupted).not.toBeNull();
    expect(evaluatePlanFeasibility(disrupted!, pools).feasible).toBe(true);
  });

  it("projects a later game when the open game lists are full and finds a repairable disruption", () => {
    const pools = bo5TradeoffRolePools();
    const state = {
      ...createBo5TradeoffPlan(),
      games: createBo5TradeoffPlan().games.map((game) =>
        game.gameIndex === 1 ? { ...game, plannedPicks: ["ksante", "kindred", "azir", "jinx", "rakan"] } : game,
      ),
    };
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    const emptyProjection = stressTestPlan(state, pools, 1);
    expect(emptyProjection.projected).toBe(true);
    expect(emptyProjection.repairs.some((item) => item.survivesSameDisruption)).toBe(true);
    const result = stressTestPlan(prepared, pools, 1);
    expect(result.projected).toBe(true);
    expect(result.status).toBe("breaks-after-tested-actions");
    expect(result.testedDisruptions).toBeGreaterThan(0);
    const repair = result.repairs.find((item) => item.survivesSameDisruption);
    expect(repair).toBeTruthy();
    const preview = previewRepair(prepared, repair!);
    const disrupted = applyDisruptionForPreview(preview, result.breakingDisruptions[0]);
    expect(disrupted).not.toBeNull();
    expect(evaluatePlanFeasibility(disrupted!, pools).feasible).toBe(true);
  });

  it("does not describe a zero-action budget as a missing opponent action", () => {
    const { state, pools } = lockedExercise();
    const result = stressTestPlan(state, pools, 0);
    expect(result.testedDisruptions).toBe(0);
    expect(result.explanation).toMatch(/no extra opponent interference/i);
    expect(result.explanation).not.toMatch(/no legal opponent action/i);
  });

  it("checks a two-action budget and labels a bounded pair search when the bound is hit", () => {
    const { state, pools } = lockedExercise();
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    const result = stressTestPlan(prepared, pools, 2);
    expect(result.testedDisruptions).toBeGreaterThan(0);
    expect(result.explanation).not.toMatch(/win probability/i);
    if (result.bounded) {
      expect(result.searchCoverage).toMatch(/bound/i);
    }
    if (result.breakingDisruptions.length > 1) {
      expect(result.minimumBreakingBudget).toBe(2);
    }
  });

  it("labels survival as a tested-scenario count", () => {
    const { state, pools } = lockedExercise();
    const result = stressTestPlan(state, pools, 1);
    expect(result.searchCoverage).toMatch(/scenario count|already infeasible|budget/);
    expect(["survives-tested-actions", "breaks-after-tested-actions", "already-impossible"]).toContain(result.status);
    expect(result.explanation).not.toMatch(/win probability/i);
  });
});
