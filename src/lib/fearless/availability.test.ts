import { describe, expect, it } from "vitest";
import { createFlyQuestDemoPlan } from "@/lib/data/demo-plan";
import { registerChampionNames, resolveChampionId } from "@/lib/data/champions";
import { updateGamePlan } from "./engine";
import { championAvailability } from "./availability";
import { lockGame, spentForGame } from "./locks";

describe("champion availability", () => {
  it("marks the FlyQuest Game 1 priority bans unavailable without spending them", () => {
    const state = createFlyQuestDemoPlan();
    for (const championId of ["aatrox", "xinzhao", "tristana", "ezreal", "nautilus"]) {
      const availability = championAvailability(state, championId, 1);
      expect(availability.status).toBe("banned-this-game");
      expect(availability.availableNow).toBe(false);
      expect(availability.availableInFutureIfUnspent).toBe(true);
      expect(availability.label).toBe("Banned this game");
    }
    expect(championAvailability(state, "ksante", 1).status).toBe("selected-by-c9");
    expect(championAvailability(state, "ornn", 1).status).toBe("selected-by-opponent");
  });

  it("keeps a banned unpicked champion available in the next game and keeps spent champions unavailable", () => {
    let state = lockGame(createFlyQuestDemoPlan(), 1);
    state = { ...state, activeGameIndex: 2 };
    expect(championAvailability(state, "aatrox", 2).availableNow).toBe(true);
    expect(championAvailability(state, "ksante", 2).status).toBe("spent-earlier");
    expect(championAvailability(state, "ksante", 1).status).toBe("selected-by-c9");
    expect(championAvailability(state, "aatrox", 1).status).toBe("banned-this-game");
    expect(spentForGame(state, 1)).toEqual([]);
  });

  it("restores eligibility when an editable ban is removed", () => {
    const state = updateGamePlan(createFlyQuestDemoPlan(), 1, {
      priorityBans: ["xinzhao", "tristana", "ezreal", "nautilus"],
    });
    expect(championAvailability(state, "aatrox", 1).availableNow).toBe(true);
  });

  it("resolves canonical names and refuses unknown champions", () => {
    registerChampionNames({ pantheon: "Pantheon" });
    expect(resolveChampionId("K'Sante")).toBe("ksante");
    expect(resolveChampionId("Kai'Sa")).toBe("kai_sa");
    expect(resolveChampionId("Xin Zhao")).toBe("xinzhao");
    expect(resolveChampionId("Dr. Mundo")).toBeNull();
    expect(resolveChampionId("Cho'Gath")).toBeNull();
    expect(resolveChampionId("Lee Sin")).toBe("leesin");
    expect(resolveChampionId("Miss Fortune")).toBeNull();
    expect(resolveChampionId("Renata Glasc")).toBe("renata_glasc");
    expect(resolveChampionId("Aurelion Sol")).toBeNull();
    expect(resolveChampionId("Wukong")).toBeNull();
    expect(resolveChampionId("Pantheon")).toBe("pantheon");
    expect(resolveChampionId("kai_sa")).toBe("kai_sa");
    expect(championAvailability(createFlyQuestDemoPlan(), "Not A Champion").status).toBe("unknown-champion");
    expect(championAvailability(createFlyQuestDemoPlan(), "Not A Champion").availableNow).toBe(false);
  });
});
