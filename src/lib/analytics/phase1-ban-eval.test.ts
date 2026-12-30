import { describe, expect, it } from "vitest";
import { runPhase1BanEval, type RawLeagueGame } from "./phase1-ban-eval";

function makeOrderedGame(
  seriesKey: string,
  date: string,
  gameIndex: number,
  teamA: string,
  bansA: string[],
  picksA: string[],
  teamB: string,
  bansB: string[],
  picksB: string[],
): RawLeagueGame {
  return {
    seriesKey,
    date,
    patch: "15.1",
    gameIndex,
    format: "best-of-3",
    draftOrderAvailable: true,
    teams: [
      { teamName: teamA, side: "blue", won: true, bans: bansA, picks: picksA },
      { teamName: teamB, side: "red", won: false, bans: bansB, picks: picksB },
    ],
    actions: [
      { order: 1, type: "ban", teamName: teamA, championId: bansA[0] },
      { order: 2, type: "ban", teamName: teamB, championId: bansB[0] },
      { order: 3, type: "ban", teamName: teamA, championId: bansA[1] },
      { order: 4, type: "ban", teamName: teamB, championId: bansB[1] },
      { order: 5, type: "ban", teamName: teamA, championId: bansA[2] },
      { order: 6, type: "ban", teamName: teamB, championId: bansB[2] },
    ],
  };
}

describe("phase-one opponent ban prediction benchmark", () => {
  it("trains strictly on 2025, evaluates on 2026, and captures repeated phase-one bans", () => {
    const games: RawLeagueGame[] = [];
    // 25 2025 games establishing repeated phase-one bans b1, b2, b3.
    for (let i = 1; i <= 25; i += 1) {
      const day = String(i).padStart(2, "0");
      games.push(
        makeOrderedGame(
          `tr-${i}`,
          `2025-10-${day}`,
          1,
          "T1",
          ["b1", "b2", "b3", "x1", "x2"],
          [`p${i}a`, `p${i}b`, `p${i}c`, `p${i}d`, `p${i}e`],
          "G2",
          ["b4", "b5", "b6", "y1", "y2"],
          [`q${i}a`, `q${i}b`, `q${i}c`, `q${i}d`, `q${i}e`],
        ),
      );
    }
    // 6 held-out 2026 series matching the same phase-one bans.
    for (let i = 1; i <= 6; i += 1) {
      const day = String(i).padStart(2, "0");
      games.push(
        makeOrderedGame(
          `ev-${i}`,
          `2026-01-${day}`,
          1,
          "T1",
          ["b1", "b2", "b3", "x1", "x2"],
          [`ep${i}a`, `ep${i}b`, `ep${i}c`, `ep${i}d`, `ep${i}e`],
          "G2",
          ["b4", "b5", "b6", "y1", "y2"],
          [`eq${i}a`, `eq${i}b`, `eq${i}c`, `eq${i}d`, `eq${i}e`],
        ),
      );
    }

    const report = runPhase1BanEval(games);
    expect(report.trainSplit.year).toBe("2025");
    expect(report.evalSplit.year).toBe("2026");
    expect(report.evalSplit.teamGames).toBe(12);
    expect(report.evalSplit.phase1Bans).toBe(36);
    expect(report.models.historicalOppBanFreq.top5Coverage).toBeGreaterThan(0.9);
    expect(report.models.chronologicalEnsemble.top5Coverage).toBeGreaterThan(0.9);
  });
});
