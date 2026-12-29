import { describe, expect, it } from "vitest";
import committedSnapshot from "./scout-snapshot.json";
import { scoutSnapshotApiPayload } from "./scout-snapshot";
import {
  applyReserveResilienceSwap,
  createBo5TradeoffPlan,
  createReserveResiliencePlan,
  RESERVE_RESILIENCE_ORIGINAL_ID,
  RESERVE_RESILIENCE_REPAIR_ID,
  reserveResilienceRolePools,
} from "./demo-plan";
import { discoverEarlierGameCounterfactuals, evaluatePlanFeasibility, stressTestPlan } from "@/lib/strategy/stress";
import { referenceStressEvaluate } from "@/lib/strategy/stress-reference.test-helper";

describe("Team Liquid resilience-improving coaching exercise", () => {
  it("reduces breaking disruptions from 3 to 0 with identical pools, opponent picks, and budget", () => {
    const pools = reserveResilienceRolePools();
    const beforeState = createReserveResiliencePlan(RESERVE_RESILIENCE_ORIGINAL_ID, "tl");
    const afterState = applyReserveResilienceSwap(beforeState, RESERVE_RESILIENCE_REPAIR_ID);

    // Both plans are legal before disruption.
    expect(evaluatePlanFeasibility(beforeState, pools).feasible).toBe(true);
    expect(evaluatePlanFeasibility(afterState, pools).feasible).toBe(true);

    // Identical opponent selections, Games 2-5, and locked games.
    for (const gameIndex of [1, 2, 3, 4, 5] as const) {
      const bGame = beforeState.games.find((g) => g.gameIndex === gameIndex)!;
      const aGame = afterState.games.find((g) => g.gameIndex === gameIndex)!;
      expect(aGame.opponentPicks).toEqual(bGame.opponentPicks);
      if (gameIndex !== 1) expect(aGame.plannedPicks).toEqual(bGame.plannedPicks);
    }
    expect(afterState.lockedGames).toEqual(beforeState.lockedGames);

    const before = stressTestPlan(beforeState, pools, 1);
    const after = stressTestPlan(afterState, pools, 1);

    expect(before.status).toBe("breaks-after-tested-actions");
    expect(before.breakingDisruptionCount).toBe(3);
    expect(before.breakingSets.map((s) => s.disruptions.map((d) => `${d.kind}:${d.championId}`).join("+")).sort()).toEqual([
      "ban:gnar",
      "ban:sylas",
      "ban:varus",
    ]);

    expect(after.status).toBe("survives-tested-actions");
    expect(after.breakingDisruptionCount).toBe(0);
    expect(after.testedDisruptions).toBe(before.testedDisruptions);
    expect(after.survivedDisruptions).toBe(after.testedDisruptions);

    // Independent zero-production-import brute-force reference agrees on both boards.
    const refBefore = referenceStressEvaluate(beforeState, pools, 1);
    const refAfter = referenceStressEvaluate(afterState, pools, 1);
    expect(before.testedDisruptions).toBe(refBefore.tested);
    expect(before.breakingDisruptionCount).toBe(refBefore.broken);
    expect(after.testedDisruptions).toBe(refAfter.tested);
    expect(after.breakingDisruptionCount).toBe(refAfter.broken);

    // Automatic earlier-game counterfactual search independently discovers G1 Karma -> Milio (and Karma -> Bard),
    // both dropping breaking scenarios from 3 -> 0 without mutating the original locked draft.
    const originalG1Snapshot = [...beforeState.games[0].plannedPicks];
    const discovered = discoverEarlierGameCounterfactuals(beforeState, pools, 1, 5);
    expect(discovered.length).toBeGreaterThanOrEqual(2);
    expect(discovered[0].afterBroken).toBe(0);
    expect(discovered[0].reduction).toBe(3);
    expect(
      discovered.some(
        (d) =>
          d.gameIndex === 1
          && d.outgoingChampionId === RESERVE_RESILIENCE_ORIGINAL_ID
          && d.incomingChampionId === RESERVE_RESILIENCE_REPAIR_ID
          && d.beforeBroken === 3
          && d.afterBroken === 0,
      ),
    ).toBe(true);
    expect(beforeState.games[0].plannedPicks).toEqual(originalG1Snapshot);
  });

  it("matches verified published Team Liquid bans (Sylas/Gnar/Varus 5/24) without treating missing entries as zero", () => {
    const tlPayload = scoutSnapshotApiPayload(committedSnapshot, "tl");
    expect(tlPayload).not.toBeNull();
    const topBans = tlPayload!.summaries.all.pack.topBans;
    for (const champ of ["sylas", "gnar", "varus"]) {
      const row = topBans.find((b) => b.championId === champ);
      expect(row, `TL should include published ban for ${champ}`).toBeDefined();
      expect(row!.count).toBe(5);
      expect(row!.sampleSize).toBe(24);
    }

    // Switching opponents changes the evidence dynamically.
    const flyPayload = scoutSnapshotApiPayload(committedSnapshot, "fly");
    expect(flyPayload).not.toBeNull();
    const flySylas = flyPayload!.summaries.all.pack.topBans.find((b) => b.championId === "sylas");
    // Missing historical entry stays undefined (never fabricated as 0/sampleSize).
    expect(flySylas).toBeUndefined();
  });

  it("preserves the original Game 5 trade-off scenario unchanged", () => {
    const tradeoff = createBo5TradeoffPlan();
    expect(tradeoff.format).toBe("Bo5");
    expect(tradeoff.games[0].plannedPicks).toContain("sejuani");
  });

  it("does not treat previous-game bans as spent champions during counterfactual search", () => {
    const pools = reserveResilienceRolePools();
    const base = createReserveResiliencePlan(RESERVE_RESILIENCE_ORIGINAL_ID, "tl");
    // Swap Karma into G2 and Rakan into G1, and ban BOTH bard and milio in G1.
    // Under Fearless rules, G1 bans must NOT prevent swapping Karma -> Milio/Bard in G2.
    const stateWithG1Bans = {
      ...base,
      games: base.games.map((g) => {
        if (g.gameIndex === 1) {
          return {
            ...g,
            priorityBans: ["bard", "milio"],
            plannedPicks: g.plannedPicks.map((id) => (id === "karma" ? "rakan" : id)),
          };
        }
        if (g.gameIndex === 2) {
          return {
            ...g,
            plannedPicks: g.plannedPicks.map((id) => (id === "rakan" ? "karma" : id)),
          };
        }
        return g;
      }),
    };
    const discovered = discoverEarlierGameCounterfactuals(stateWithG1Bans, pools, 1, 5);
    expect(
      discovered.some(
        (d) =>
          d.gameIndex === 2
          && d.outgoingChampionId === "karma"
          && d.incomingChampionId === "milio"
          && d.afterBroken === 0,
      ),
    ).toBe(true);
  });
});
