import { describe, expect, it } from "vitest";
import type { CorpusGame } from "./corpus";
import { buildHistoricalScopeView } from "./scopes";

function game(partial: Partial<CorpusGame> & Pick<CorpusGame, "seriesKey" | "date" | "teams">): CorpusGame {
  return {
    patch: "16.1",
    gameIndex: 1,
    format: "Bo3",
    actions: [],
    draftOrderAvailable: true,
    ...partial,
  };
}

const sample: CorpusGame[] = [
  game({
    seriesKey: "a",
    date: "2026-01-01",
    teams: [
      { teamName: "Cloud9 Kia", side: "blue", won: true, bans: ["vi"], picks: ["sejuani"], firstKill: true, firstObjectives: [], firstTower: true, firstVoidGrub: false, jungleChampionId: "sejuani", jungleInference: "neutral-minion-gap" },
      { teamName: "FlyQuest", side: "red", won: false, bans: ["azir"], picks: ["orianna"], firstKill: false, firstObjectives: [], firstTower: false, firstVoidGrub: true, jungleChampionId: "maokai", jungleInference: "neutral-minion-gap" },
    ],
  }),
  game({
    seriesKey: "b",
    date: "2026-02-01",
    gameIndex: 3,
    patch: "16.2",
    teams: [
      { teamName: "FlyQuest", side: "blue", won: true, bans: ["vi"], picks: ["ahri"], firstKill: true, firstObjectives: [], firstTower: true, firstVoidGrub: true, jungleChampionId: "vi", jungleInference: "neutral-minion-gap" },
      { teamName: "Team Liquid", side: "red", won: false, bans: ["ksante"], picks: ["jinx"], firstKill: false, firstObjectives: [], firstTower: false, firstVoidGrub: false, jungleChampionId: "xin_zhao", jungleInference: "neutral-minion-gap" },
    ],
  }),
];

describe("historical scopes", () => {
  it("keeps head-to-head, opponent-all, Cloud9, and league populations separate", () => {
    const headToHead = buildHistoricalScopeView(sample, { scope: "head-to-head", opponentName: "FlyQuest", patch: "all", game: "all" });
    const opponentAll = buildHistoricalScopeView(sample, { scope: "opponent-all", opponentName: "FlyQuest", patch: "all", game: "all" });
    const cloud9 = buildHistoricalScopeView(sample, { scope: "cloud9-all", opponentName: "FlyQuest", patch: "all", game: "all" });
    const league = buildHistoricalScopeView(sample, { scope: "league", opponentName: "FlyQuest", patch: "all", game: "all" });

    expect(headToHead.games).toBe(1);
    expect(headToHead.topBans[0]).toMatchObject({ championId: "azir", count: 1, sampleSize: 1 });
    expect(opponentAll.games).toBe(2);
    expect(opponentAll.topBans.map((row) => row.championId).sort()).toEqual(["azir", "vi"]);
    expect(cloud9.games).toBe(1);
    expect(cloud9.topPicks[0]?.championId).toBe("sejuani");
    expect(league.teamGames).toBe(4);
    expect(league.games).toBe(2);
    expect(headToHead.population).not.toBe(opponentAll.population);
  });

  it("recalculates when the patch or game filter changes", () => {
    const patched = buildHistoricalScopeView(sample, { scope: "opponent-all", opponentName: "FlyQuest", patch: "16.2", game: "all" });
    const later = buildHistoricalScopeView(sample, { scope: "opponent-all", opponentName: "FlyQuest", patch: "all", game: "later" });
    expect(patched.games).toBe(1);
    expect(patched.topPicks[0]?.championId).toBe("ahri");
    expect(later.games).toBe(1);
    expect(later.firstBlood).toBe(1);
  });

  it("does not show a jungle association below the sample threshold", () => {
    const view = buildHistoricalScopeView(sample, { scope: "opponent-all", opponentName: "FlyQuest", patch: "all", game: "all" });
    expect(view.jungleMacro).toEqual([]);
    expect(view.jungleInferenceGames).toBe(2);
    expect(view.notes.some((note) => note.includes("not a prediction"))).toBe(true);
  });
});
