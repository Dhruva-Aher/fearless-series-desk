import { describe, expect, it } from "vitest";
import { toggleGameChampion } from "@/lib/fearless/engine";
import { lockGame } from "@/lib/fearless/locks";
import { analyzeGame5Outlook, formatGame5Outlook } from "./tradeoff-comparison";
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

  it("keeps C9 Game 5 picks assigned while counting remaining completions and backup junglers", () => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state: SeriesState = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);

    state = toggleGameChampion(state, 5, "plannedPicks", "graves");
    const afterGraves = compareTradeoffFromState(state);
    expect(afterGraves.mode).toBe("locked");
    if (afterGraves.mode !== "locked") return;
    expect(afterGraves.assignedJungleId).toBe("graves");
    expect(afterGraves.jungleOptions).toEqual(["kindred"]);
    expect(afterGraves.openRoleCount).toBe(4);
    expect(afterGraves.uniqueAssignments).toBe(2);
    expect(afterGraves.feasible).toBe(true);

    for (const championId of ["renekton", "leblanc", "aphelios", "lulu"]) {
      state = toggleGameChampion(state, 5, "plannedPicks", championId);
    }
    const complete = compareTradeoffFromState(state);
    expect(complete.mode).toBe("locked");
    if (complete.mode !== "locked") return;
    expect(complete.assignedJungleId).toBe("graves");
    expect(complete.jungleOptions).toEqual(["kindred"]);
    expect(complete.openRoleCount).toBe(0);
    expect(complete.uniqueAssignments).toBe(1);
    expect(complete.feasible).toBe(true);
    expect(formatGame5Outlook(complete)).toBe(
      "Game 5 jungle is Graves. Current composition covers five roles. Backup jungler: Kindred.",
    );

    for (const championId of ["irelia", "kindred", "ryze", "caitlyn", "thresh"]) {
      state = toggleGameChampion(state, 5, "opponentPicks", championId);
    }
    const contested = compareTradeoffFromState(state);
    expect(contested.mode).toBe("locked");
    if (contested.mode !== "locked") return;
    expect(contested.feasible).toBe(true);
    expect(contested.uniqueAssignments).toBe(1);
    expect(contested.jungleOptions).toEqual([]);
    const locked = lockGame(state, 5, context);
    expect(locked.lockedGames).toContain(5);
    const afterLock = compareTradeoffFromState(locked);
    expect(afterLock.mode).toBe("locked");
    if (afterLock.mode !== "locked") return;
    expect(afterLock.assignedJungleId).toBe("graves");
    expect(afterLock.feasible).toBe(true);
    expect(afterLock.openRoleCount).toBe(0);
    expect(formatGame5Outlook(afterLock)).toContain("Current composition covers five roles.");
  });

  it.each(["keep", "kindred"] as const)("keeps the Game 5 outlook unchanged when only the viewed tab changes on the %s path", (path) => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state: SeriesState = createBo5TradeoffPlan();
    if (path === "kindred") {
      state = toggleGameChampion(state, 1, "plannedPicks", BO5_TRADEOFF_CHAMPION_ID);
      state = toggleGameChampion(state, 1, "plannedPicks", BO5_TRADEOFF_ALTERNATE_ID);
    }
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);
    for (const championId of ["renekton", "graves", "leblanc", "aphelios", "lulu"]) {
      state = toggleGameChampion(state, 5, "plannedPicks", championId);
    }
    const baseline = analyzeGame5Outlook(state);
    for (const gameIndex of [1, 2, 3, 4, 5] as const) {
      expect(analyzeGame5Outlook({ ...state, activeGameIndex: gameIndex })).toEqual(baseline);
    }
    expect(baseline.feasible).toBe(true);
    expect(baseline.openRoleCount).toBe(0);
  });

  it("keeps empty, partial, banned, and locked Game 5 outlooks independent of the viewed tab", () => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    const assertInvariant = (state: SeriesState) => {
      const baseline = analyzeGame5Outlook(state);
      for (const gameIndex of [1, 2, 3, 4, 5] as const) {
        expect(analyzeGame5Outlook({ ...state, activeGameIndex: gameIndex })).toEqual(baseline);
      }
      return baseline;
    };

    let state: SeriesState = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);
    expect(assertInvariant(state).assignedChampionIds).toEqual([]);

    state = toggleGameChampion(state, 5, "plannedPicks", "graves");
    expect(assertInvariant(state).assignedJungleId).toBe("graves");

    state = toggleGameChampion(state, 5, "opponentPicks", "kindred");
    state = toggleGameChampion(state, 5, "priorityBans", "nidalee");
    const partial = assertInvariant(state);
    expect(partial.jungleOptions).not.toContain("kindred");

    for (const championId of ["renekton", "leblanc", "aphelios", "lulu"]) {
      state = toggleGameChampion(state, 5, "plannedPicks", championId);
    }
    for (const championId of ["irelia", "ryze", "caitlyn", "thresh"]) {
      state = toggleGameChampion(state, 5, "opponentPicks", championId);
    }
    const complete = assertInvariant(state);
    expect(complete.openRoleCount).toBe(0);
    expect(complete.feasible).toBe(true);

    state = lockGame(state, 5, context);
    expect(assertInvariant(state).assignedJungleId).toBe("graves");
  });
});
