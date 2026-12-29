import { describe, expect, it } from "vitest";
import type { CorpusGame, CorpusTeamGame } from "@/lib/grid/corpus";
import { evaluateLeagueBanCoverage, isValidCalendarDate } from "./league-ban-eval";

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

  it("rejects impossible calendar dates while accepting real leap days and year boundaries", () => {
    expect(isValidCalendarDate("2024-02-29")).toBe(true);
    expect(isValidCalendarDate("2000-02-29")).toBe(true);
    expect(isValidCalendarDate("2025-12-31")).toBe(true);
    expect(isValidCalendarDate("2026-01-01")).toBe(true);

    expect(isValidCalendarDate("2025-02-31")).toBe(false);
    expect(isValidCalendarDate("2025-02-29")).toBe(false);
    expect(isValidCalendarDate("1900-02-29")).toBe(false);
    expect(isValidCalendarDate("2025-13-01")).toBe(false);
    expect(isValidCalendarDate("2025-00-15")).toBe(false);
    expect(isValidCalendarDate("2025-04-31")).toBe(false);
    expect(isValidCalendarDate("2025-01-00")).toBe(false);
    expect(isValidCalendarDate("2025-1-1")).toBe(false);
    expect(isValidCalendarDate(undefined)).toBe(false);

    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("d1", "2025-02-31", 1, "BadA", "BadB", sharedBans),
      game("d2", "2025-02-29", 1, "BadC", "BadD", sharedBans),
      game("d3", "2025-13-01", 1, "BadE", "BadF", sharedBans),
      game("d4", "2025-00-15", 1, "BadG", "BadH", sharedBans),
      game("d5", "2025-04-31", 1, "BadI", "BadJ", sharedBans),
      game("leap-ok", "2024-02-29", 1, "LeapA", "LeapB", sharedBans),
    ];
    const result = evaluateLeagueBanCoverage(games);
    expect(result.excluded.invalidDateGames).toBe(5);
    expect(result.games).toBe(3);
  });

  it("prevents a series spanning midnight from training on its own earlier game", () => {
    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("series-midnight", "2025-03-01", 1, "NightA", "NightB", sharedBans),
      game("series-midnight", "2025-03-02", 2, "NightA", "NightB", sharedBans),
    ];
    const result = evaluateLeagueBanCoverage(games);
    expect(result.seriesSpanningMultipleDates).toBe(1);
    expect(result.evaluation.team.banCoverage).toBe(0);
    expect(result.evaluation.recentTeam.banCoverage).toBe(0);

    // Input-order invariant
    const reversed = evaluateLeagueBanCoverage([...games].reverse());
    expect(reversed).toEqual(result);
  });

  it("excludes overlapping multi-day series until they fully conclude", () => {
    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("span", "2025-03-01", 1, "SpanA", "SpanB", sharedBans),
      game("span", "2025-03-03", 2, "SpanA", "SpanB", sharedBans),
      game("overlap", "2025-03-02", 1, "SpanA", "OtherB", sharedBans),
      game("after", "2025-03-04", 1, "SpanA", "ThirdB", sharedBans),
    ];
    const result = evaluateLeagueBanCoverage(games);
    // Span concludes 2025-03-03, so it must NOT train overlap (2025-03-02)
    // and MUST train after (2025-03-04).
    // SpanA plays 2 games in span (0%), 1 game in overlap (0%), 1 game in after (100%):
    // Team decisions: 8 total (4 games x 2 teams). Only SpanA in "after" (1/8) gets a hit.
    expect(result.evaluation.team.banCoverage).toBeCloseTo(1 / 8, 6);
  });

  it("counts incomplete ban sets and inconsistent dates within one series without leaking", () => {
    const games: CorpusGame[] = [
      game("warm-a", "2025-01-01", 1, "WarmA", "WarmB", ["ksante", "vi", "azir", "jinx", "lulu"]),
      game("warm-b", "2025-01-01", 1, "WarmC", "WarmD", ["renekton", "maokai", "ryze", "aphelios", "alistar"]),
      game("mixed", "2025-03-01", 1, "MixA", "MixB", sharedBans),
      game("mixed", "2025-02-31", 2, "MixA", "MixB", sharedBans),
      {
        ...game("short-bans", "2025-03-02", 1, "ShortA", "ShortB", sharedBans),
        teams: [
          team("ShortA", ["ornn", "ahri", "varus"]),
          { ...team("ShortB", sharedBans), side: "red" },
        ],
      },
    ];
    const result = evaluateLeagueBanCoverage(games);
    expect(result.excluded.invalidDateGames).toBe(1);
    expect(result.excluded.inconsistentSeriesDateGames).toBe(1);
    expect(result.excluded.incompleteBanSets).toBe(1);
  });
});
