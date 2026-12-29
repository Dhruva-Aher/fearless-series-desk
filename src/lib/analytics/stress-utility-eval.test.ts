import { describe, expect, it } from "vitest";
import type { GridPlayerGameRecord } from "@/lib/grid/players";
import type { CompetitiveRole, HistoricalDraft } from "@/lib/types";
import { computeMaxUncoveredRoleDeficit, evaluateRetrospectiveStressUtility } from "./stress-utility-eval";

function makePlayerRows(
  seriesId: string,
  opponentId: string,
  date: string,
  gameIndex: 1 | 2 | 3 | 4 | 5,
  c9Picks: Record<CompetitiveRole, string>,
  oppPicks: Record<CompetitiveRole, string>,
): GridPlayerGameRecord[] {
  const roles: CompetitiveRole[] = ["top", "jungle", "mid", "bot", "support"];
  const out: GridPlayerGameRecord[] = [];
  for (const role of roles) {
    out.push({
      seriesId,
      opponentId,
      team: "c9",
      playerId: `c9-${role}`,
      playerName: `C9_${role}`,
      gameIndex,
      patch: "15.1",
      date,
      gameTimestamp: `${date}T00:00:00Z`,
      championId: c9Picks[role],
      laneMinions: role === "jungle" || role === "support" ? 10 : 200,
      neutralMonsters: role === "jungle" ? 150 : 10,
      visionScore: role === "support" ? 80 : 20,
      role,
      roleSource: role === "jungle" || role === "support" ? "box-score" : "champion-inferred",
      spentEntering: [],
      unavailableBeforePick: [],
    });
    out.push({
      seriesId,
      opponentId,
      team: "opponent",
      playerId: `opp-${role}`,
      playerName: `Opp_${role}`,
      gameIndex,
      patch: "15.1",
      date,
      gameTimestamp: `${date}T00:00:00Z`,
      championId: oppPicks[role],
      laneMinions: role === "jungle" || role === "support" ? 10 : 200,
      neutralMonsters: role === "jungle" ? 150 : 10,
      visionScore: role === "support" ? 80 : 20,
      role,
      roleSource: role === "jungle" || role === "support" ? "box-score" : "champion-inferred",
      spentEntering: [],
      unavailableBeforePick: [],
    });
  }
  return out;
}

function makeDraft(
  seriesId: string,
  opponentId: string,
  date: string,
  gameIndex: 1 | 2 | 3,
  ourPicks: string[],
  opponentPicks: string[],
  opponentBans: string[],
): HistoricalDraft {
  return {
    matchId: `${seriesId}:${gameIndex}`,
    opponentId,
    patch: "15.1",
    date,
    seriesGameIndex: gameIndex,
    side: "blue",
    result: "win",
    ourBans: [],
    opponentBans,
    ourPicks,
    opponentPicks,
    spentEntering: [],
  };
}

describe("retrospective stress-utility evaluation", () => {
  it("abstains when no strictly earlier series provides complete five-role pools", () => {
    const c9 = { top: "ksante", jungle: "vi", mid: "azir", bot: "jinx", support: "rakan" };
    const opp = { top: "ornn", jungle: "skarner", mid: "ahri", bot: "varus", support: "rell" };
    const drafts = [
      makeDraft("s1", "fly", "2025-02-01", 1, Object.values(c9), Object.values(opp), []),
      makeDraft("s1", "fly", "2025-02-01", 2, ["gnar", "sejuani", "orianna", "ezreal", "braum"], ["aatrox", "maokai", "viktor", "kai_sa", "nautilus"], []),
      makeDraft("s1", "fly", "2025-02-01", 3, ["renekton", "nocturne", "sylas", "aphelios", "alistar"], ["rumble", "poppy", "taliyah", "jhin", "leona"], []),
    ];
    const players = makePlayerRows("s1", "fly", "2025-02-01", 1, c9, opp);
    const result = evaluateRetrospectiveStressUtility(drafts, players);
    expect(result.eligibleLaterGames.total).toBe(1);
    expect(result.preSeriesPlanning.evaluatedDecisions).toBe(0);
    expect(result.preSeriesPlanning.abstentions.incompletePriorC9Pool).toBe(1);
    expect(result.betweenGameCoaching.evaluatedDecisions).toBe(0);
    expect(result.betweenGameCoaching.abstentions.cannotBuildPreSeriesPlan).toBe(1);
  });

  it("evaluates strictly pre-series pools without target-game leakage and never substitutes illustrative pools", () => {
    const priorC9 = { top: "ksante", jungle: "vi", mid: "azir", bot: "jinx", support: "rakan" };
    const priorOpp = { top: "ornn", jungle: "skarner", mid: "ahri", bot: "varus", support: "rell" };
    const g1C9 = { top: "renekton", jungle: "nocturne", mid: "sylas", bot: "aphelios", support: "alistar" };
    const g1Opp = { top: "rumble", jungle: "poppy", mid: "taliyah", bot: "jhin", support: "leona" };
    const g2C9 = { top: "jayce", jungle: "wukong", mid: "syndra", bot: "xayah", support: "lulu" };
    const g2Opp = { top: "camille", jungle: "viego", mid: "ryze", bot: "caitlyn", support: "thresh" };
    const targetC9 = { top: "gnar", jungle: "sejuani", mid: "orianna", bot: "ezreal", support: "braum" };
    const targetOpp = { top: "aatrox", jungle: "maokai", mid: "viktor", bot: "kai_sa", support: "nautilus" };

    const drafts = [
      makeDraft("p1", "fly", "2025-01-10", 1, Object.values(priorC9), Object.values(priorOpp), []),
      makeDraft("s2", "fly", "2025-02-01", 1, Object.values(g1C9), Object.values(g1Opp), []),
      makeDraft("s2", "fly", "2025-02-01", 2, Object.values(g2C9), Object.values(g2Opp), []),
      makeDraft("s2", "fly", "2025-02-01", 3, Object.values(targetC9), Object.values(targetOpp), ["vi"]),
    ];
    const players = [
      ...makePlayerRows("p1", "fly", "2025-01-10", 1, priorC9, priorOpp),
      ...makePlayerRows("s2", "fly", "2025-02-01", 1, g1C9, g1Opp),
      ...makePlayerRows("s2", "fly", "2025-02-01", 2, g2C9, g2Opp),
      ...makePlayerRows("s2", "fly", "2025-02-01", 3, targetC9, targetOpp),
    ];

    const result = evaluateRetrospectiveStressUtility(drafts, players);
    expect(result.betweenGameCoaching.evaluatedDecisions).toBe(1);
    expect(result.betweenGameCoaching.decisionsFlaggedVulnerable).toBe(1);
    expect(result.betweenGameCoaching.decisionsBrokenByObserved).toBe(1);
    expect(result.betweenGameCoaching.flaggedAndBrokenByObserved).toBe(1);
    expect(result.betweenGameCoaching.totalValidDisruptionsTested).toBeGreaterThan(0);
    // Same-day series s2 must not leak into its own pre-series prior pool
    const sameDayResult = evaluateRetrospectiveStressUtility(
      [
        makeDraft("p1", "fly", "2025-02-01", 1, Object.values(priorC9), Object.values(priorOpp), []),
        ...drafts.slice(1),
      ],
      [
        ...makePlayerRows("p1", "fly", "2025-02-01", 1, priorC9, priorOpp),
        ...players.slice(10),
      ],
    );
    expect(sameDayResult.preSeriesPlanning.evaluatedDecisions).toBe(0);
  });

  it("Bug 1: repair survival is invariant to opponentBans array order (full intervention set)", () => {
    const priorC9 = { top: "ksante", jungle: "vi", mid: "azir", bot: "jinx", support: "rakan" };
    const priorC9Alt = { top: "gnar", jungle: "sejuani", mid: "orianna", bot: "ezreal", support: "braum" };
    const priorOpp = { top: "ornn", jungle: "skarner", mid: "ahri", bot: "varus", support: "rell" };
    const g1C9 = { top: "renekton", jungle: "nocturne", mid: "sylas", bot: "aphelios", support: "alistar" };
    const g1Opp = { top: "rumble", jungle: "poppy", mid: "taliyah", bot: "jhin", support: "leona" };
    const g2C9 = { top: "jayce", jungle: "wukong", mid: "syndra", bot: "xayah", support: "lulu" };
    const g2Opp = { top: "camille", jungle: "viego", mid: "ryze", bot: "caitlyn", support: "thresh" };
    const targetC9 = { top: "aatrox", jungle: "maokai", mid: "viktor", bot: "kai_sa", support: "nautilus" };
    const targetOpp = { top: "chogath", jungle: "lee_sin", mid: "galio", bot: "lucian", support: "renata" };

    // Five bans hitting every champion in priorC9 (the most frequent plan), in forward and reverse order.
    const bansForward = ["ksante", "vi", "azir", "jinx", "rakan"];
    const bansReversed = [...bansForward].reverse();

    const makeFixture = (bans: string[]) =>
      evaluateRetrospectiveStressUtility(
        [
          makeDraft("p1", "fly", "2025-01-08", 1, Object.values(priorC9), Object.values(priorOpp), []),
          makeDraft("p2", "fly", "2025-01-09", 1, Object.values(priorC9), Object.values(priorOpp), []),
          makeDraft("p3", "fly", "2025-01-10", 1, Object.values(priorC9Alt), Object.values(priorOpp), []),
          makeDraft("s2", "fly", "2025-02-01", 1, Object.values(g1C9), Object.values(g1Opp), []),
          makeDraft("s2", "fly", "2025-02-01", 2, Object.values(g2C9), Object.values(g2Opp), []),
          makeDraft("s2", "fly", "2025-02-01", 3, Object.values(targetC9), Object.values(targetOpp), bans),
        ],
        [
          ...makePlayerRows("p1", "fly", "2025-01-08", 1, priorC9, priorOpp),
          ...makePlayerRows("p2", "fly", "2025-01-09", 1, priorC9, priorOpp),
          ...makePlayerRows("p3", "fly", "2025-01-10", 1, priorC9Alt, priorOpp),
          ...makePlayerRows("s2", "fly", "2025-02-01", 1, g1C9, g1Opp),
          ...makePlayerRows("s2", "fly", "2025-02-01", 2, g2C9, g2Opp),
          ...makePlayerRows("s2", "fly", "2025-02-01", 3, targetC9, targetOpp),
        ],
      );

    const forward = makeFixture(bansForward).betweenGameCoaching;
    const reversed = makeFixture(bansReversed).betweenGameCoaching;
    expect(forward.evaluatedDecisions).toBe(1);
    expect(reversed.evaluatedDecisions).toBe(1);
    expect(forward.decisionsBrokenByObserved).toBe(1);
    expect(reversed.decisionsBrokenByObserved).toBe(1);
    expect(forward.repairsSurvivingObserved).toBe(reversed.repairsSurvivingObserved);
    expect(forward.baselines).toEqual(reversed.baselines);
    // A 1-selection repair cannot survive all 5 bans simultaneously.
    expect(forward.repairsSurvivingObserved).toBe(0);
  });

  it("Bug 2: all pre-observation baselines count survival consistently when plan survives", () => {
    const priorC9 = { top: "ksante", jungle: "vi", mid: "azir", bot: "jinx", support: "rakan" };
    const priorOpp = { top: "ornn", jungle: "skarner", mid: "ahri", bot: "varus", support: "rell" };
    const g1C9 = { top: "renekton", jungle: "nocturne", mid: "sylas", bot: "aphelios", support: "alistar" };
    const g1Opp = { top: "rumble", jungle: "poppy", mid: "taliyah", bot: "jhin", support: "leona" };
    const g2C9 = { top: "jayce", jungle: "wukong", mid: "syndra", bot: "xayah", support: "lulu" };
    const g2Opp = { top: "camille", jungle: "viego", mid: "ryze", bot: "caitlyn", support: "thresh" };
    const targetC9 = { top: "gnar", jungle: "sejuani", mid: "orianna", bot: "ezreal", support: "braum" };
    const targetOpp = { top: "aatrox", jungle: "maokai", mid: "viktor", bot: "kai_sa", support: "nautilus" };

    const result = evaluateRetrospectiveStressUtility(
      [
        makeDraft("p1", "fly", "2025-01-10", 1, Object.values(priorC9), Object.values(priorOpp), []),
        makeDraft("s2", "fly", "2025-02-01", 1, Object.values(g1C9), Object.values(g1Opp), []),
        makeDraft("s2", "fly", "2025-02-01", 2, Object.values(g2C9), Object.values(g2Opp), []),
        makeDraft("s2", "fly", "2025-02-01", 3, Object.values(targetC9), Object.values(targetOpp), ["zed"]),
      ],
      [
        ...makePlayerRows("p1", "fly", "2025-01-10", 1, priorC9, priorOpp),
        ...makePlayerRows("s2", "fly", "2025-02-01", 1, g1C9, g1Opp),
        ...makePlayerRows("s2", "fly", "2025-02-01", 2, g2C9, g2Opp),
        ...makePlayerRows("s2", "fly", "2025-02-01", 3, targetC9, targetOpp),
      ],
    ).betweenGameCoaching;

    expect(result.evaluatedDecisions).toBe(1);
    expect(result.decisionsBrokenByObserved).toBe(0);
    for (const [name, b] of Object.entries(result.baselines)) {
      expect(b.survivedObservedAfterAction, `baseline ${name} should record survival`).toBe(1);
    }
    expect(result.hindsightReferences.hindsightGreedyHeuristic.survivedWithHindsight).toBe(1);
    expect(result.hindsightReferences.hindsightFrequencyHeuristic.survivedWithHindsight).toBe(1);
    expect(result.hindsightReferences.exactHindsightFeasibilityBound.survivedWithHindsight).toBe(1);
  });

  it("Bug 3: excludes already-infeasible starting plans instead of inflating observed breaks", () => {
    const priorC9 = { top: "ksante", jungle: "vi", mid: "azir", bot: "jinx", support: "rakan" };
    const priorOpp = { top: "ornn", jungle: "skarner", mid: "ahri", bot: "varus", support: "rell" };
    // G1 & G2 use champions present in priorC9 so pre-series planning collides with spent champions.
    const g1C9 = { top: "ksante", jungle: "nocturne", mid: "sylas", bot: "aphelios", support: "alistar" };
    const g1Opp = { top: "rumble", jungle: "poppy", mid: "taliyah", bot: "jhin", support: "leona" };
    const g2C9 = { top: "jayce", jungle: "wukong", mid: "syndra", bot: "xayah", support: "lulu" };
    const g2Opp = { top: "camille", jungle: "viego", mid: "ryze", bot: "caitlyn", support: "thresh" };
    const targetC9 = { top: "gnar", jungle: "sejuani", mid: "orianna", bot: "ezreal", support: "braum" };
    const targetOpp = { top: "aatrox", jungle: "maokai", mid: "viktor", bot: "kai_sa", support: "nautilus" };

    // Pre-series plan only sees priorC9, so it collides with spent ksante from G1 -> excluded as initialPlanInfeasible.
    const result = evaluateRetrospectiveStressUtility(
      [
        makeDraft("p1", "fly", "2025-01-10", 1, Object.values(priorC9), Object.values(priorOpp), []),
        makeDraft("s2", "fly", "2025-02-01", 1, Object.values(g1C9), Object.values(g1Opp), []),
        makeDraft("s2", "fly", "2025-02-01", 2, Object.values(g2C9), Object.values(g2Opp), []),
        // Zero opponent overlap with any C9 pool champion.
        makeDraft("s2", "fly", "2025-02-01", 3, Object.values(targetC9), Object.values(targetOpp), ["zed"]),
      ],
      [
        ...makePlayerRows("p1", "fly", "2025-01-10", 1, priorC9, priorOpp),
        ...makePlayerRows("s2", "fly", "2025-02-01", 1, g1C9, g1Opp),
        ...makePlayerRows("s2", "fly", "2025-02-01", 2, g2C9, g2Opp),
        ...makePlayerRows("s2", "fly", "2025-02-01", 3, targetC9, targetOpp),
      ],
    ).preSeriesPlanning;

    expect(result.initiallyFeasibleDecisions).toBe(0);
    expect(result.evaluatedDecisions).toBe(0);
    expect(result.initiallyInfeasibleDecisions).toBe(1);
    expect(result.abstentions.initialPlanInfeasible).toBe(1);
    expect(result.decisionsFlaggedVulnerable).toBe(0);
    expect(result.decisionsBrokenByObserved).toBe(0);
  });

  it("computes exact uncovered-role deficit even when conflict witness has empty roles", () => {
    const pools = {
      top: ["ksante"],
      jungle: ["vi"],
      mid: ["azir"],
      bot: ["jinx"],
      support: ["lulu"],
    };
    const spent = new Set<string>();
    for (const champ of ["ksante", "vi", "azir", "jinx", "lulu"]) {
      const deficit = computeMaxUncoveredRoleDeficit(pools, spent, 3, [
        { disruptions: [{ kind: "ban", championId: champ, gameIndex: 3 }] },
      ]);
      expect(deficit, `banning ${champ} must leave 1 uncovered role`).toBe(1);
    }
    const doubleDeficit = computeMaxUncoveredRoleDeficit(pools, spent, 3, [
      {
        disruptions: [
          { kind: "ban", championId: "ksante", gameIndex: 3 },
          { kind: "ban", championId: "vi", gameIndex: 3 },
        ],
      },
    ]);
    expect(doubleDeficit).toBe(2);
  });
});
