import { describe, expect, it } from "vitest";
import type { CorpusGame, CorpusTeamGame } from "@/lib/grid/corpus";
import { evaluateLeagueBanCoverage } from "./league-ban-eval";

function team(teamName: string, bans: string[]): CorpusTeamGame {
  return {
    teamName,
    side: "blue",
    won: false,
    bans,
    picks: ["aatrox", "sejuani", "azir", "jinx", "rakan"],
    firstKill: null,
    firstObjectives: [],
    firstTower: null,
    firstVoidGrub: null,
    jungleChampionId: null,
    jungleInference: "unknown",
  };
}

function game(seriesKey: string, date: string, gameIndex: number, home: string, away: string, bans: string[]): CorpusGame {
  return {
    seriesKey,
    date,
    patch: "15.1",
    gameIndex,
    format: "Bo3",
    teams: [team(home, bans), { ...team(away, bans), side: "red" }],
    actions: [],
    draftOrderAvailable: false,
  };
}

const sharedBans = ["ornn", "skarner", "ahri", "varus", "rell"];

describe("league ban-set walk forward", () => {
  it("does not let unseen teams learn from other series on the same evaluation date", () => {
    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("eval-a", "2025-02-01", 1, "NewA", "NewB", sharedBans),
      game("eval-b", "2025-02-01", 1, "NewC", "NewD", sharedBans),
      game("eval-c", "2025-02-01", 1, "NewE", "NewF", sharedBans),
    ];
    const shuffled = [games[4], games[1], games[3], games[0], games[2]];
    const result = evaluateLeagueBanCoverage(games);
    const again = evaluateLeagueBanCoverage(shuffled);
    expect(result.evaluation.team.banCoverage).toBe(0);
    expect(result.evaluation.recentTeam.banCoverage).toBe(0);
    expect(again.evaluation.team.banCoverage).toBe(result.evaluation.team.banCoverage);
    expect(again.decisions).toBe(result.decisions);
  });

  it("lets those teams use the previous date on a later day", () => {
    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("eval-a", "2025-02-01", 1, "NewA", "NewB", sharedBans),
      game("eval-b", "2025-02-01", 1, "NewC", "NewD", sharedBans),
      game("eval-c", "2025-02-01", 1, "NewE", "NewF", sharedBans),
      game("later-a", "2025-02-02", 1, "NewA", "NewB", sharedBans),
    ];
    const result = evaluateLeagueBanCoverage(games);
    expect(result.evaluation.team.banCoverage).toBeGreaterThan(0);
    const laterOnly = evaluateLeagueBanCoverage(games.filter((item) => item.date !== "2025-02-01" || item.seriesKey.startsWith("warm") || item.seriesKey.startsWith("eval")));
    expect(laterOnly.warmupEnd).toBeTruthy();
  });

  it("does not train on an earlier game of the same series", () => {
    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("series-x", "2025-03-01", 1, "SoloA", "SoloB", sharedBans),
      game("series-x", "2025-03-01", 2, "SoloA", "SoloB", sharedBans),
    ];
    const result = evaluateLeagueBanCoverage(games);
    expect(result.evaluation.team.banCoverage).toBe(0);
    expect(result.evaluation.recentTeam.banCoverage).toBe(0);
  });

  it("counts warmup-cutoff games as excluded and ignores invalid dates", () => {
    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("eval-a", "2025-02-01", 1, "NewA", "NewB", sharedBans),
      game("bad-date", "not-a-date", 1, "BadA", "BadB", sharedBans),
      game("unknown-date", "unknown", 1, "UnkA", "UnkB", sharedBans),
    ];
    const result = evaluateLeagueBanCoverage(games);
    expect(result.warmupEnd).toBe("2025-01-01");
    expect(result.excluded.sameDayAsWarmupCutoff).toBe(2);
    expect(result.excluded.invalidDateGames).toBe(1);
    expect(result.excluded.unknownDateGames).toBe(1);
    expect(result.evaluation.team.banCoverage).toBe(0);
  });
});
