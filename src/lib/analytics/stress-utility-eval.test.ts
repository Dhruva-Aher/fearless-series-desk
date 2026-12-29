import { describe, expect, it } from "vitest";
import type { GridPlayerGameRecord } from "@/lib/grid/players";
import type { CompetitiveRole, HistoricalDraft } from "@/lib/types";
import { evaluateRetrospectiveStressUtility } from "./stress-utility-eval";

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
});
