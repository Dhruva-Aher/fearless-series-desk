import { describe, expect, it } from "vitest";
import { createFlyQuestDemoPlan } from "./demo-plan";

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