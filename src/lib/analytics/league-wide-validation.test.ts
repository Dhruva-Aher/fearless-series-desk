import { describe, expect, it } from "vitest";
import {
  runLeagueWideValidation,
  type LeagueGameRecord,
} from "./league-wide-validation";

function game(
  seriesKey: string,
  date: string,
  gameIndex: number,
  teamA: string,
  picksA: string[],
  jA: string,
  teamB: string,
  picksB: string[],
  jB: string,
  bansA: string[] = [],
  bansB: string[] = [],
): LeagueGameRecord {
  return {
    seriesKey,
    date,
    patch: "15.1",
    gameIndex,
    format: "best-of-3",
    draftOrderAvailable: true,
    teams: [
      { teamName: teamA, side: "blue", won: true, bans: bansA, picks: picksA, jungleChampionId: jA, jungleInference: "neutral-minion-gap" },
      { teamName: teamB, side: "red", won: false, bans: bansB, picks: picksB, jungleChampionId: jB, jungleInference: "neutral-minion-gap" },
    ],
  };
}

/** Independent naive reference check for Top-K share without importing production helpers. */
function naiveTopKShare(priorPicks: string[], targetPicks: string[], k: number): number {
  const counts = new Map<string, number>();
  for (const p of priorPicks) counts.set(p, (counts.get(p) ?? 0) + 1);
  const top = new Set(
    [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, k)
      .map(([id]) => id),
  );
  return targetPicks.filter((p) => top.has(p)).length / targetPicks.length;
}

describe("league-wide historical validation (strict chronology & independent checks)", () => {
  it("excludes same-day, overlapping midnight-crossing, and invalid-date series from training", () => {
    const records: LeagueGameRecord[] = [
      // 4 strictly prior completed series (< 2025-02-01) -> below minPriorSeries = 5!
      game("p1", "2025-01-01", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      game("p2", "2025-01-05", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      game("p3", "2025-01-10", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      game("p4", "2025-01-15", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      // Overlapping midnight-crossing series ending on 2025-02-01 (MUST be excluded!)
      game("overlap", "2025-01-31", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      game("overlap", "2025-02-01", 2, "A", ["c6", "c7", "c8", "c9", "c10"], "c7", "X", ["x6", "x7", "x8", "x9", "x10"], "x7"),
      // Same-day series (MUST be excluded!)
      game("sameday", "2025-02-01", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      // Invalid calendar date (MUST be excluded!)
      game("baddate", "2025-02-31", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      // Evaluated series starting on 2025-02-01
      game("eval", "2025-02-01", 1, "A", ["c1", "c2", "c3", "c4", "c5"], "c2", "B", ["b1", "b2", "b3", "b4", "b5"], "b2"),
    ];
    const report = runLeagueWideValidation(records, []);
    expect(report.audit.invalidDateGamesExcluded).toBe(1);
    expect(report.evaluationA_championDepletion.primaryTop3Min5.eligibleTeamSeries).toBe(0);
  });

  it("matches independent naive Top-3 depletion calculation and detects off-pool jungle crisis", () => {
    const priorGames: LeagueGameRecord[] = [];
    for (let i = 1; i <= 5; i += 1) {
      priorGames.push(
        game(
          `p${i}`,
          `2025-01-0${i}`,
          1,
          "A",
          ["c1", "j1", "c3", "c4", "c5"],
          "j1",
          "X",
          ["x1", "x2", "x3", "x4", "x5"],
          "x2",
        ),
      );
    }
    // Eval Bo3 for Team A:
    // G1 spends j1 (Team A's ONLY prior jungler!).
    // G2 uses unrelated picks.
    // G3 forces Team A onto j_new (outside pre-series jungle pool -> offPool = true!).
    const evalSeries = [
      game("eval", "2025-02-01", 1, "A", ["c1", "j1", "c3", "c4", "c5"], "j1", "B", ["b1", "b2", "b3", "b4", "b5"], "b2"),
      game("eval", "2025-02-01", 2, "A", ["c6", "c7", "c8", "c9", "c10"], "c7", "B", ["b6", "b7", "b8", "b9", "b10"], "b7"),
      game("eval", "2025-02-01", 3, "A", ["c11", "j_new", "c13", "c14", "c15"], "j_new", "B", ["b11", "b12", "b13", "b14", "b15"], "b12"),
    ];
    const report = runLeagueWideValidation([...priorGames, ...evalSeries], []);

    // Independent Top-3 share check for Game 1 (5/5 in pool, top 3 = {c1, c3, c4} -> 3/5 = 0.6).
    const allPriorPicksA = priorGames.flatMap((g) => g.teams[0].picks);
    const expectedG1Share = naiveTopKShare(allPriorPicksA, evalSeries[0].teams[0].picks, 3);
    const actualG1 = report.evaluationA_championDepletion.primaryTop3Min5.byGameIndex[0];
    expect(actualG1.share).toBeCloseTo(expectedG1Share, 10);

    // Vulnerability detection must catch the 0-live-jungler Game 3 off-pool crisis.
    const vuln = report.evaluationB_jungleVulnerability.primaryMin5;
    expect(vuln.evaluatedOpportunities).toBe(1);
    expect(vuln.offPoolRate).toBe(1);
    expect(vuln.jungleDepthLe1VsOffPool.tp).toBe(1);
    expect(vuln.jungleDepthLe1VsOffPool.fp).toBe(0);
    expect(vuln.jungleDepthLe1VsOffPool.recall).toBe(1);
    expect(vuln.baselineNoneVsOffPool.tp).toBe(0);
  });

  it("rejects counterfactual Game 1 swaps that illegally repeat an intervening Game 2 pick", () => {
    // 5 prior series giving Team A two pre-series junglers: j_common (5x), j_alt (1x)
    const records: LeagueGameRecord[] = [];
    for (let i = 1; i <= 5; i += 1) {
      records.push(
        game(`p${i}`, `2025-01-0${i}`, 1, "A", ["c1", "j_common", "c3", "c4", "c5"], "j_common", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      );
    }
    records.push(
      game("p6", "2025-01-06", 1, "A", ["c1", "j_alt", "c3", "c4", "c5"], "j_alt", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
    );
    // Eval Bo3: G1 picks j_common, G2 picks j_alt, G3 forces Team A onto j_new.
    // Swapping G1 j_common -> j_alt would ILLEGALLY duplicate G2's j_alt pick -> must NOT be attempted!
    records.push(
      game("e1", "2025-02-01", 1, "A", ["c1", "j_common", "c3", "c4", "c5"], "j_common", "B", ["b1", "b2", "b3", "b4", "b5"], "b2"),
      game("e1", "2025-02-01", 2, "A", ["c6", "j_alt", "c8", "c9", "c10"], "j_alt", "B", ["b6", "b7", "b8", "b9", "b10"], "b7"),
      game("e1", "2025-02-01", 3, "A", ["c11", "j_new", "c13", "c14", "c15"], "j_new", "B", ["b11", "b12", "b13", "b14", "b15"], "b12"),
    );
    const report = runLeagueWideValidation(records, []);
    const cf = report.evaluationC_fixedOpponentCounterfactual.primaryMin5;
    expect(cf.evaluatedOffPoolCrises).toBe(1);
    expect(cf.swapsAttempted).toBe(0);
    expect(cf.noAlternativeAvailable).toBe(1);
    expect(cf.repairedPoolSizeStrictlyIncreased).toBe(0);
    expect(cf.repairedSurvivedExactObservedGameG).toBe(0);
  });

  it("counts 1-for-1 swaps separately from strict pool-size increases", () => {
    // Team A has j_common (5x), j_alt (1x). G1 picks j_common, G2 picks unrelated, G3 picks j_new.
    // Swapping G1 j_common -> j_alt keeps live pre-series pool size equal (1 -> 1), NOT strictly increased!
    const records: LeagueGameRecord[] = [];
    for (let i = 1; i <= 5; i += 1) {
      records.push(
        game(`p${i}`, `2025-01-0${i}`, 1, "A", ["c1", "j_common", "c3", "c4", "c5"], "j_common", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      );
    }
    records.push(
      game("p6", "2025-01-06", 1, "A", ["c1", "j_alt", "c3", "c4", "c5"], "j_alt", "X", ["x1", "x2", "x3", "x4", "x5"], "x2"),
      game("e1", "2025-02-01", 1, "A", ["c1", "j_common", "c3", "c4", "c5"], "j_common", "B", ["b1", "b2", "b3", "b4", "b5"], "b2"),
      game("e1", "2025-02-01", 2, "A", ["c6", "c7", "c8", "c9", "c10"], "c7", "B", ["b6", "b7", "b8", "b9", "b10"], "b7"),
      game("e1", "2025-02-01", 3, "A", ["c11", "j_new", "c13", "c14", "c15"], "j_new", "B", ["b11", "b12", "b13", "b14", "b15"], "b12"),
    );
    const report = runLeagueWideValidation(records, []);
    const cf = report.evaluationC_fixedOpponentCounterfactual.primaryMin5;
    expect(cf.swapsAttempted).toBe(1);
    expect(cf.repairedPoolSizeStrictlyIncreased).toBe(0);
    expect(cf.repairedPoolSizeUnchangedSwap).toBe(1);
  });
});
