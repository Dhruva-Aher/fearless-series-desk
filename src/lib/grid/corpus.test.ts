import { describe, expect, it } from "vitest";
import { mapSeriesToCorpusGames, summarizeTeamScope } from "./corpus";

describe("league corpus mapping", () => {
  it("keeps both teams, draft order, and excludes incomplete picks", () => {
    const mapped = mapSeriesToCorpusGames({
      id: "series-1",
      startedAt: "2026-03-01T00:00:00Z",
      format: "Bo3",
      valid: true,
      teams: [{ id: "1", name: "Cloud9 Kia" }, { id: "2", name: "FlyQuest" }],
      games: [
        {
          sequenceNumber: 1,
          startedAt: "2026-03-01T00:00:00Z",
          titleVersion: { name: "16.5.1" },
          teams: [
            {
              id: "1",
              name: "Cloud9 Kia",
              side: "blue",
              won: true,
              firstKill: true,
              objectives: [{ type: "destroyTower", completedFirst: true }, { type: "slayVoidGrub", completedFirst: false }],
              players: [
                { id: "p1", character: { name: "KSante" }, unitKills: [{ unitName: "neutralMinion", count: 1 }] },
                { id: "p2", character: { name: "Sejuani" }, unitKills: [{ unitName: "neutralMinion", count: 12 }] },
                { id: "p3", character: { name: "Azir" }, unitKills: [{ unitName: "neutralMinion", count: 2 }] },
                { id: "p4", character: { name: "Jinx" }, unitKills: [{ unitName: "neutralMinion", count: 0 }] },
                { id: "p5", character: { name: "Rakan" }, unitKills: [{ unitName: "neutralMinion", count: 1 }] },
              ],
            },
            {
              id: "2",
              name: "FlyQuest",
              side: "red",
              won: false,
              firstKill: false,
              objectives: [{ type: "destroyTower", completedFirst: false }, { type: "slayVoidGrub", completedFirst: true }],
            },
          ],
          draftActions: Array.from({ length: 20 }, (_, index) => ({
            type: index < 6 || (index >= 12 && index < 16) ? "ban" : "pick",
            sequenceNumber: index + 1,
            drafter: { id: index % 2 === 0 ? "1" : "2" },
            draftable: { name: `Champ${index}` },
          })),
        },
        {
          sequenceNumber: 2,
          teams: [{ id: "1", name: "Cloud9 Kia" }, { id: "2", name: "FlyQuest" }],
          draftActions: [{ type: "pick", sequenceNumber: 1, drafter: { id: "1" }, draftable: { name: "Ahri" } }],
        },
      ],
    }, "local-1");

    expect(mapped.games).toHaveLength(1);
    expect(mapped.games[0].teams[0].teamName).toBe("Cloud9 Kia");
    expect(mapped.games[0].teams[1].teamName).toBe("FlyQuest");
    expect(mapped.games[0].draftOrderAvailable).toBe(true);
    expect(mapped.games[0].actions[0].order).toBe(1);
    expect(mapped.exclusions["incomplete-picks"]).toBe(1);
    const summary = summarizeTeamScope(mapped.games, "Cloud9 Kia");
    expect(summary.games).toBe(1);
    expect(summary.firstBlood).toBe(1);
    expect(mapped.games[0].teams[0].jungleChampionId).toBe("sejuani");
    expect(mapped.games[0].teams[0].firstTower).toBe(true);
    expect(mapped.games[0].teams[1].firstVoidGrub).toBe(true);
  });

  it("marks an invalid series without emitting its games", () => {
    const mapped = mapSeriesToCorpusGames({
      id: "series-invalid",
      valid: false,
      teams: [{ id: "1", name: "Cloud9 Kia" }, { id: "2", name: "FlyQuest" }],
      games: [{ sequenceNumber: 1 }, { sequenceNumber: 2 }],
    }, "local-invalid");
    expect(mapped.games).toEqual([]);
    expect(mapped.exclusions["series-marked-invalid"]).toBe(1);
    expect(mapped.exclusions["series-marked-invalid-games"]).toBeUndefined();
  });
});
