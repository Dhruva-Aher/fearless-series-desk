import { describe, expect, it } from "vitest";
import { toggleGameChampion } from "@/lib/fearless/engine";
import { lockGame } from "@/lib/fearless/locks";
import {
  BO5_TRADEOFF_ALTERNATE_ID,
  BO5_TRADEOFF_CHAMPION_ID,
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
} from "./demo-plan";
import { compareTradeoffFromState } from "./tradeoff-comparison";
import type { SeriesState } from "@/lib/types";

describe("Game 5 tradeoff comparison", () => {
  it("recomputes jungle options from the edited series instead of the original fixture", () => {
    const original = compareTradeoffFromState(createBo5TradeoffPlan());
    expect(original.mode).toBe("open");
    if (original.mode !== "open") return;
    expect(original.fromCurrentPlan).toBe(false);
    expect(original.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options).toEqual([
      "graves",
      "kindred",
    ]);

    let edited = createBo5TradeoffPlan();
    edited = toggleGameChampion(edited, 5, "priorityBans", "graves");
    const next = compareTradeoffFromState(edited);
    expect(next.mode).toBe("open");
    if (next.mode !== "open") return;
    expect(next.fromCurrentPlan).toBe(true);
    expect(next.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options).toEqual(["kindred"]);
    expect(next.alternative.terminalResilience?.roles.find((role) => role.role === "jungle")?.options).toEqual(["sejuani"]);
  });

  it.each(["keep", "kindred"] as const)("removes Game 5 opponent picks and bans from the locked %s comparison", (path) => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state: SeriesState = createBo5TradeoffPlan();
    if (path === "kindred") {
      state = toggleGameChampion(state, 1, "plannedPicks", BO5_TRADEOFF_CHAMPION_ID);
      state = toggleGameChampion(state, 1, "plannedPicks", BO5_TRADEOFF_ALTERNATE_ID);
    }
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);

    const initial = compareTradeoffFromState(state);
    expect(initial.mode).toBe("locked");
    if (initial.mode !== "locked") return;
    expect(initial.uniqueAssignments).toBe(4);
    expect(initial.jungleOptions).toContain("graves");

    state = toggleGameChampion(state, 5, "opponentPicks", "graves");
    const afterPick = compareTradeoffFromState(state);
    expect(afterPick.mode).toBe("locked");
    if (afterPick.mode !== "locked") return;
    expect(afterPick.jungleOptions).not.toContain("graves");
    expect(afterPick.uniqueAssignments).toBe(2);
    expect(afterPick.feasible).toBe(true);

    if (path === "keep") {
      state = toggleGameChampion(state, 5, "priorityBans", "kindred");
      const afterBan = compareTradeoffFromState(state);
      expect(afterBan.mode).toBe("locked");
      if (afterBan.mode !== "locked") return;
      expect(afterBan.jungleOptions).toEqual([]);
      expect(afterBan.uniqueAssignments).toBe(0);
      expect(afterBan.feasible).toBe(false);
    }
  });
});
