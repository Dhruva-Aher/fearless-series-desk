import { describe, expect, it } from "vitest";
import { CHAMPIONS } from "./champions";
import {
  BO5_TRADEOFF_ALTERNATE_ID,
  BO5_TRADEOFF_CHAMPION_ID,
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
  createFlyQuestDemoPlan,
  fillGame5ExerciseComposition,
} from "./demo-plan";
import { assignRoles } from "@/lib/draft/composition";
import { lockEligibility, lockGame, validateGamePlan } from "@/lib/fearless/locks";
import { toggleGameChampion } from "@/lib/fearless/engine";
import type { SeriesState } from "@/lib/types";

describe("FlyQuest demo plan", () => {
  it("does not target previously spent picks with later-game priority bans", () => {
    const plan = createFlyQuestDemoPlan();
    const spent = new Set<string>();

    for (const game of plan.games) {
      expect(game.priorityBans.filter((championId) => spent.has(championId))).toEqual([]);
      for (const championId of [...game.plannedPicks, ...game.opponentPicks]) {
        spent.add(championId);
      }
    }

    const gameThree = plan.games.find((game) => game.gameIndex === 3);
    expect(gameThree?.priorityBans).toEqual(["camille", "gwen", "jax"]);
    expect(gameThree?.winCondition).not.toContain("Zyra/Skarner");
  });
});

describe("Bo5 tradeoff plan", () => {
  it("builds a legal exercise with forty distinct picks and an open Game 5", () => {
    const ids = new Set(CHAMPIONS.map((champion) => champion.id));
    const plan = createBo5TradeoffPlan();
    const picks = plan.games.flatMap((game) => [...game.plannedPicks, ...game.opponentPicks]);
    expect(plan.format).toBe("Bo5");
    expect(plan.games[0].plannedPicks).toHaveLength(5);
    expect(plan.games[0].opponentPicks).toHaveLength(5);
    expect(plan.games[4].plannedPicks).toEqual([]);
    expect(new Set(picks).size).toBe(40);
    expect(plan.games[2].opponentPicks).toContain("leesin");
    expect(plan.games[2].opponentPicks).not.toContain("kindred");
    expect(plan.games[3].priorityBans).not.toContain("leesin");
    expect(picks.every((id) => ids.has(id))).toBe(true);
    for (const game of plan.games) {
      expect(validateGamePlan(plan, game.gameIndex).filter((issue) => issue.kind !== "incomplete")).toEqual([]);
    }
  });

  it.each(["keep", "kindred"] as const)("locks Games 1 through 4 on the %s path", (path) => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state: SeriesState = createBo5TradeoffPlan();
    if (path === "kindred") {
      state = toggleGameChampion(state, 1, "plannedPicks", BO5_TRADEOFF_CHAMPION_ID);
      state = toggleGameChampion(state, 1, "plannedPicks", BO5_TRADEOFF_ALTERNATE_ID);
    }
    for (const gameIndex of [1, 2, 3, 4] as const) {
      const eligibility = lockEligibility(state, gameIndex, context);
      expect(eligibility.ok, eligibility.ok ? "" : eligibility.message).toBe(true);
      state = lockGame(state, gameIndex, context);
    }
    expect(state.activeGameIndex).toBe(5);
    expect(state.spentChampions).toContain("leesin");
    expect(state.games[3].priorityBans).not.toContain("leesin");
    state = toggleGameChampion(state, 5, "opponentPicks", "graves");
    const notes = state.games[4].notes;
    const win = state.games[4].winCondition;
    const lockedBefore = state.games.slice(0, 4).map((game) => [...game.plannedPicks, ...game.opponentPicks, game.winCondition, game.notes]);
    const filled = fillGame5ExerciseComposition(state);
    expect(filled).not.toBeNull();
    expect(filled?.games[4].opponentPicks[0]).toBe("graves");
    expect(filled?.games[4].plannedPicks).not.toContain("graves");
    expect(filled?.games[4].plannedPicks).toHaveLength(5);
    expect(filled?.games[4].opponentPicks).toHaveLength(5);
    expect(filled?.games[4].notes).toBe(notes);
    expect(filled?.games[4].winCondition).toBe(win);
    expect(filled?.games.slice(0, 4).map((game) => [...game.plannedPicks, ...game.opponentPicks, game.winCondition, game.notes])).toEqual(lockedBefore);
    expect(assignRoles(filled!.games[4].plannedPicks, pools.c9)).toHaveLength(5);
    expect(assignRoles(filled!.games[4].opponentPicks, pools.opponent)).toHaveLength(5);
    expect(lockEligibility(filled!, 5, context).ok).toBe(true);
  });

  it("keeps mandatory Game 5 selections for both teams and restores the prior board on a copied undo snapshot", () => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let state: SeriesState = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);
    state = toggleGameChampion(state, 5, "plannedPicks", "graves");
    state = toggleGameChampion(state, 5, "opponentPicks", "kindred");
    state = toggleGameChampion(state, 5, "priorityBans", "nidalee");
    const before = structuredClone(state);
    const filled = fillGame5ExerciseComposition(state);
    expect(filled?.games[4].plannedPicks[0]).toBe("graves");
    expect(filled?.games[4].opponentPicks[0]).toBe("kindred");
    expect(filled?.games[4].plannedPicks).not.toContain("kindred");
    expect(filled?.games[4].opponentPicks).not.toContain("graves");
    expect(filled?.games[4].priorityBans).toEqual(["nidalee"]);
    expect(filled?.games[4].plannedPicks).not.toContain("nidalee");
    expect(filled?.games[4].opponentPicks).not.toContain("nidalee");
    expect(state).toEqual(before);
    const again = fillGame5ExerciseComposition(filled!);
    expect(again?.games[4].plannedPicks).toEqual(filled?.games[4].plannedPicks);
    expect(again?.games[4].opponentPicks).toEqual(filled?.games[4].opponentPicks);
    expect(before.games[4].plannedPicks).toEqual(["graves"]);
  });

  it("preserves a C9 Graves selection and an opponent Kindred selection", () => {
    const pools = bo5TradeoffRolePools();
    const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
    let graves: SeriesState = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) graves = lockGame(graves, gameIndex, context);
    graves = toggleGameChampion(graves, 5, "plannedPicks", "graves");
    const gravesFilled = fillGame5ExerciseComposition(graves);
    expect(gravesFilled?.games[4].plannedPicks).toContain("graves");
    expect(gravesFilled?.games[4].opponentPicks).not.toContain("graves");

    let kindred: SeriesState = createBo5TradeoffPlan();
    for (const gameIndex of [1, 2, 3, 4] as const) kindred = lockGame(kindred, gameIndex, context);
    kindred = toggleGameChampion(kindred, 5, "opponentPicks", "kindred");
    const kindredFilled = fillGame5ExerciseComposition(kindred);
    expect(kindredFilled?.games[4].opponentPicks).toContain("kindred");
    expect(kindredFilled?.games[4].plannedPicks).not.toContain("kindred");
  });
});
