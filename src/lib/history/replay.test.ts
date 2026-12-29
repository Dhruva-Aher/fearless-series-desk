import { describe, expect, it } from "vitest";
import type { CorpusGame } from "@/lib/grid/corpus";
import { buildHistoricalReplay, revealLaterGames } from "./replay";

function game(partial: Partial<CorpusGame> & Pick<CorpusGame, "seriesKey" | "gameIndex" | "date">): CorpusGame {
  return {
    patch: "16.1",
    format: "Bo5",
    draftOrderAvailable: true,
    actions: [],
    teams: [
      { teamName: "Cloud9 Kia", side: "blue", won: true, bans: ["vi"], picks: ["ksante", "sejuani", "azir", "jinx", "rakan"], firstKill: true, firstObjectives: ["dragon"], firstTower: true, firstVoidGrub: false, jungleChampionId: "sejuani", jungleInference: "neutral-minion-gap" },
      { teamName: "Team Liquid", side: "red", won: false, bans: ["orianna"], picks: ["ornn", "maokai", "ahri", "varus", "rell"], firstKill: false, firstObjectives: [], firstTower: false, firstVoidGrub: true, jungleChampionId: "maokai", jungleInference: "neutral-minion-gap" },
    ],
    ...partial,
  };
}

describe("historical replay", () => {
  it("hides later games and does not use them for earlier ban ranks", () => {
    const series = [
      game({ seriesKey: "s1", gameIndex: 1, date: "2026-04-01" }),
      game({
        seriesKey: "s1",
        gameIndex: 2,
        date: "2026-04-01",
        teams: [
          { teamName: "Cloud9 Kia", side: "red", won: false, bans: [], picks: ["renekton", "vi", "orianna", "kai_sa", "alistar"], firstKill: false, firstObjectives: [], firstTower: false, firstVoidGrub: false, jungleChampionId: "vi", jungleInference: "neutral-minion-gap" },
          { teamName: "Team Liquid", side: "blue", won: true, bans: ["azir"], picks: ["jayce", "xin_zhao", "viktor", "xayah", "leona"], firstKill: true, firstObjectives: ["baron"], firstTower: true, firstVoidGrub: true, jungleChampionId: "xin_zhao", jungleInference: "neutral-minion-gap" },
        ],
      }),
      game({
        seriesKey: "s1",
        gameIndex: 3,
        date: "2026-04-01",
        teams: [
          { teamName: "Cloud9 Kia", side: "blue", won: true, bans: [], picks: ["gnar", "nocturne", "viktor", "ziggs", "braum"], firstKill: true, firstObjectives: [], firstTower: true, firstVoidGrub: true, jungleChampionId: "nocturne", jungleInference: "neutral-minion-gap" },
          { teamName: "Team Liquid", side: "red", won: false, bans: ["sejuani"], picks: ["rumble", "skarner", "sylas", "ezreal", "bard"], firstKill: false, firstObjectives: [], firstTower: false, firstVoidGrub: false, jungleChampionId: "skarner", jungleInference: "neutral-minion-gap" },
        ],
      }),
    ];
    const futureLeak = game({
      seriesKey: "later",
      gameIndex: 1,
      date: "2026-05-01",
      teams: [
        { teamName: "Cloud9 Kia", side: "blue", won: false, bans: [], picks: ["aatrox", "nidalee", "akali", "ezreal", "nautilus"], firstKill: false, firstObjectives: [], firstTower: false, firstVoidGrub: false, jungleChampionId: "nidalee", jungleInference: "neutral-minion-gap" },
        { teamName: "Team Liquid", side: "red", won: true, bans: ["sejuani"], picks: ["gwen", "viego", "ahri", "jinx", "rakan"], firstKill: true, firstObjectives: [], firstTower: true, firstVoidGrub: true, jungleChampionId: "viego", jungleInference: "neutral-minion-gap" },
      ],
    });
    const view = buildHistoricalReplay({ seriesGames: series, leagueGames: [...series, futureLeak], stopAfter: 2 });
    expect(view.visibleGames.map((item) => item.gameIndex)).toEqual([1, 2]);
    expect(view.withheldLaterGames).toBe(1);
    expect(view.spentChampionIds).toContain("sejuani");
    expect(view.earlierOpponentBans.some((row) => row.championId === "sejuani")).toBe(false);
    expect(view.predictedNextBans.some((row) => row.championId === "sejuani")).toBe(false);
    const revealed = revealLaterGames(series, 2);
    expect(revealed[0]?.teams.some((team) => team.bans.includes("sejuani"))).toBe(true);
  });

  it("excludes a same-day series when intra-day order is unknown", () => {
    const series = [game({ seriesKey: "s1", gameIndex: 1, date: "2026-04-01" })];
    const sameDay = game({
      seriesKey: "same-day",
      gameIndex: 1,
      date: "2026-04-01",
      teams: [
        { teamName: "Cloud9 Kia", side: "blue", won: false, bans: [], picks: ["aatrox", "nidalee", "akali", "ezreal", "nautilus"], firstKill: false, firstObjectives: [], firstTower: false, firstVoidGrub: false, jungleChampionId: "nidalee", jungleInference: "neutral-minion-gap" },
        { teamName: "Team Liquid", side: "red", won: true, bans: ["sejuani"], picks: ["gwen", "viego", "ahri", "jinx", "rakan"], firstKill: true, firstObjectives: [], firstTower: true, firstVoidGrub: true, jungleChampionId: "viego", jungleInference: "neutral-minion-gap" },
      ],
    });
    const view = buildHistoricalReplay({ seriesGames: series, leagueGames: [...series, sameDay], stopAfter: 1 });
    expect(view.earlierOpponentBans.some((row) => row.championId === "sejuani")).toBe(false);
    expect(view.earlierOpponentBans.some((row) => row.championId === "orianna")).toBe(true);
  });
});
