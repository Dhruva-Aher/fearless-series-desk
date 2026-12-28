import { describe, expect, it } from "vitest";
import { CHAMPIONS } from "./champions";
import { createBo5TradeoffPlan, createFlyQuestDemoPlan } from "./demo-plan";
import { validateGamePlan } from "@/lib/fearless/locks";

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
    expect(picks.every((id) => ids.has(id))).toBe(true);
    for (const game of plan.games) {
      expect(validateGamePlan(plan, game.gameIndex).filter((issue) => issue.kind !== "incomplete")).toEqual([]);
    }
  });
});
