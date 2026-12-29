import { describe, expect, it } from "vitest";
import {
  buildSyntheticBoundaryView,
  buildSyntheticScopeSummary,
  listSyntheticSeries,
  revealSyntheticOutcome,
  SYNTHETIC_OPPONENTS,
} from "./synthetic";

describe("synthetic historical exercise", () => {
  it("uses only fictional opponent identities distinct from real LCS/LCK/LEC teams", () => {
    const names = SYNTHETIC_OPPONENTS.map((item) => item.name);
    expect(names).toEqual(["Northbridge Five", "Redline Athletics"]);
    expect(names.some((name) => /cloud9|flyquest|liquid|lyon|dignitas|100 thieves|shopify|disguised|loud/i.test(name))).toBe(false);
  });

  it("keeps denominators separate across games, independent series, and availability opportunities", () => {
    const splitA = buildSyntheticScopeSummary("northbridge", "opponent-split-a");
    const splitB = buildSyntheticScopeSummary("northbridge", "opponent-split-b");
    const league = buildSyntheticScopeSummary("northbridge", "synthetic-league");

    expect(splitA.provenance).toBe("Synthetic historical exercise");
    expect(splitA.seriesCount).toBe(2);
    expect(splitA.gamesPlayed).toBe(4);
    expect(splitB.gamesPlayed).toBe(5);
    expect(league.gamesPlayed).toBeGreaterThan(splitA.gamesPlayed + splitB.gamesPlayed);
    expect(splitA.topBans[0].sparseWarning).toBe(true);
    expect(splitA.topBans[0].banRate.interval).not.toBeNull();
    expect(splitA.topPicks[0].availabilityOpportunities).toBeGreaterThanOrEqual(splitA.topPicks[0].pickCount);
  });

  it("freezes pre-boundary history strictly before the decision series date with zero future leakage", () => {
    const series = listSyntheticSeries("northbridge");
    const latest = series[0]; // Split B decision series (2026-02-21)
    const boundary = buildSyntheticBoundaryView("northbridge", latest.seriesId, 1);

    expect(boundary.visibleGames).toHaveLength(1);
    expect(boundary.withheldGames).toBe(latest.games - 1);
    expect(boundary.priorHistory.dateRange.to < boundary.cutoffDate).toBe(true);
    expect(boundary.baselineHistory.dateRange.to < boundary.cutoffDate).toBe(true);
    expect(boundary.leakageNote).toContain(boundary.cutoffDate);

    // Earlier series on 2026-01-10 has zero prior games and must not leak later games
    const earliest = series[series.length - 1];
    const earliestBoundary = buildSyntheticBoundaryView("northbridge", earliest.seriesId, 1);
    expect(earliestBoundary.priorHistory.gamesPlayed).toBe(0);
    expect(earliestBoundary.priorHistory.topBans).toEqual([]);
  });

  it("reveals later synthetic outcomes and compares original vs alternative plans honestly", () => {
    const boundary = buildSyntheticBoundaryView("northbridge", "syn-nb-4", 1);
    const reveal = revealSyntheticOutcome("northbridge", "syn-nb-4", 1, boundary.decisionOptions[0].id);

    expect(reveal.revealedGames).toHaveLength(2);
    expect(reveal.planComparison).toHaveLength(2);
    expect(reveal.planComparison[0].label).toContain("[Selected]");
    expect(reveal.evidenceCaveat).toMatch(/not real professional/i);
  });
});
