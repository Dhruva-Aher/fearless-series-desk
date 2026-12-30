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

  it("preserves phase-one > phase-two > meta ordering in sameSeriesBanSheet without clamping to 0.99", () => {
    const games: RawLeagueGame[] = [];
    // Train history includes BOTH "z_p1" AND "a_p2" so both sit in the candidate universe!
    // If scores were clamped to 0.99, alphabetical "a_p2" would beat phase-1 "z_p1" for Top-1.
    for (let i = 1; i <= 30; i += 1) {
      const day = String(i).padStart(2, "0");
      games.push(
        makeOrderedGame(
          `tr-${i}`,
          `2025-12-${day}`,
          1,
          "X",
          ["z_p1", "a_p2", "z_meta", "x1", "x2"],
          [`p${i}a`, `p${i}b`, `p${i}c`, `p${i}d`, `p${i}e`],
          "Y",
          ["q1", "q2", "q3", "y1", "y2"],
          [`r${i}a`, `r${i}b`, `r${i}c`, `r${i}d`, `r${i}e`],
        ),
      );
    }
    // Eval Bo3 in 2026:
    // G1: T1 bans "z_p1" (phase-1), "u1", "u2" in P1, and "a_p2" in P2.
    // G2: T1 bans "z_p1", "u3", "u4" in P1. If scores were clamped to 0.99, alphabetical "a_p2"
    //     would beat phase-1 "z_p1" for Top-1! Unclamped scores keep "z_p1" at rank 1.
    games.push(
      makeOrderedGame(
        "ev-sheet",
        "2026-01-10",
        1,
        "T1",
        ["z_p1", "u1", "u2", "a_p2", "v1"],
        ["ep1", "ep2", "ep3", "ep4", "ep5"],
        "G2",
        ["g1", "g2", "g3", "g4", "g5"],
        ["eq1", "eq2", "eq3", "eq4", "eq5"],
      ),
      makeOrderedGame(
        "ev-sheet",
        "2026-01-10",
        2,
        "T1",
        ["z_p1", "u3", "u4", "v2", "v3"],
        ["ep6", "ep7", "ep8", "ep9", "ep10"],
        "G2",
        ["g6", "g7", "g8", "g9", "g10"],
        ["eq6", "eq7", "eq8", "eq9", "eq10"],
      ),
    );
    const report = runPhase1BanEval(games);
    // Across 4 team-games, T1 G2 hits z_p1 at rank 1 (1/3 = 0.333), whereas alphabetical clamping gives 0.
    expect(report.models.sameSeriesBanSheet.top1Coverage).toBeGreaterThan(0);
  });
});

describe("phase-one benchmark never reads unfinished, same-day or future series", () => {
  const match = (key: string, date: string, gameIndex: number, tag: string) =>
    makeOrderedGame(
      key, date, gameIndex,
      "T1", [`${tag}1`, `${tag}2`, `${tag}3`, `${tag}x`, `${tag}y`], [`${key}${gameIndex}a`],
      "T2", [`${tag}4`, `${tag}5`, `${tag}6`, `${tag}w`, `${tag}z`], [`${key}${gameIndex}b`],
    );
  // With no legitimately earlier series, history-based rankings have no candidates.
  const coverage = (games: RawLeagueGame[]) => {
    const { models } = runPhase1BanEval(games);
    return [models.historicalOppBanFreq.top5Coverage, models.recentMeta30d.top5Coverage];
  };

  it("excludes another series played the same day", () => {
    expect(coverage([match("a", "2026-02-01", 1, "u"), match("b", "2026-02-01", 1, "u")])).toEqual([0, 0]);
  });

  it("excludes a series that started earlier but has not finished", () => {
    expect(coverage([
      match("a", "2026-02-01", 1, "u"),
      match("a", "2026-02-03", 2, "u"),
      match("b", "2026-02-02", 1, "u"),
    ])).toEqual([0, 0]);
  });

  it("excludes later series", () => {
    expect(coverage([match("a", "2026-02-01", 1, "u"), match("b", "2026-02-05", 1, "v")])).toEqual([0, 0]);
  });
});
