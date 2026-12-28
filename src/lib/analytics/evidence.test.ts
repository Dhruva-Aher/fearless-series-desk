import { describe, expect, it } from "vitest";
import type { HistoricalDraft } from "@/lib/types";
import {
  buildEvidenceTable,
  buildRecommendationEvidence,
  compactEvidenceTable,
  materializeEvidenceTable,
  materializeRecommendationEvidence,
} from "./evidence";

function draft(
  matchId: string,
  over: Partial<HistoricalDraft> = {},
): HistoricalDraft {
  return {
    matchId,
    opponentId: "fly",
    patch: "15.22",
    date: "2025-01-01",
    seriesGameIndex: 1,
    side: "blue",
    result: "win",
    ourBans: [],
    opponentBans: [],
    ourPicks: [],
    opponentPicks: [],
    spentEntering: [],
    ...over,
  };
}

describe("opportunity-adjusted evidence", () => {
  it("round-trips the compact snapshot representation without changing denominators", () => {
    const source = [
      draft("a", { opponentPicks: ["aatrox"], ourBans: ["azir"] }),
      draft("b", { spentEntering: ["aatrox"] }),
    ];
    const table = buildEvidenceTable(source, ["aatrox", "azir"]);
    expect(materializeEvidenceTable(compactEvidenceTable(table))).toEqual(table);
  });

  it("rejects malformed or internally inconsistent compact counts", () => {
    expect(() =>
      materializeEvidenceTable({
        draftCount: 2,
        seriesCount: 2,
        dateRange: { from: "", to: "" },
        byChampion: { aatrox: [1, 0, 0] },
      }),
    ).toThrow(/Invalid compact evidence shape/);
    expect(() =>
      materializeEvidenceTable({
        draftCount: 2,
        seriesCount: 2,
        dateRange: { from: "", to: "" },
        byChampion: { aatrox: [2, 2, 0, 0, 1, 1, 1, 0, 0] },
      }),
    ).toThrow(/Invalid compact opportunity counts/);
  });
  it("reports both raw 5/20 frequency and Fearless-adjusted 5/8 pick rate", () => {
    const drafts = Array.from({ length: 20 }, (_, index) => {
      const spent = index < 12;
      const picked = index >= 12 && index < 17;
      return draft(`series-${index}-g1`, {
        spentEntering: spent ? ["aatrox"] : [],
        opponentPicks: picked ? ["aatrox"] : [],
      });
    });

    const evidence = materializeRecommendationEvidence(
      buildRecommendationEvidence(drafts, "fly"),
    ).opponentAll.byChampion.aatrox.picks;
    expect(evidence).toEqual({
      count: 5,
      opportunities: 8,
      rawCount: 5,
      rawOpportunities: 20,
      preDraftOpportunities: 8,
      seriesCount: 5,
      seriesOpportunities: 8,
    });
  });

  it("keeps recent and decayed histories chronological and series-based", () => {
    const drafts = Array.from({ length: 12 }, (_, index) => draft(`series-${index}-g1`, {
      date: `2025-01-${String(index + 1).padStart(2, "0")}`,
      opponentPicks: index >= 10 ? ["aatrox"] : [],
    }));
    const evidence = buildRecommendationEvidence(drafts, "fly");

    expect(evidence.opponentSeriesCount).toBe(12);
    expect(evidence.recent.draftCount).toBe(10);
    expect(materializeEvidenceTable(evidence.recent).byChampion.aatrox.picks.rawCount).toBe(2);
    expect(evidence.decayed.halfLifeSeries).toBe(10);
    expect(evidence.decayed.byChampion.aatrox.picks).toBeGreaterThan(0);
    expect(evidence.decayed.byChampion.aatrox.picks).toBeLessThan(evidence.decayed.effectiveDraftWeight);
  });

  it("excludes only first-phase bans from pick opportunities", () => {
    const phaseOne = draft("g1", { ourBans: ["aatrox"] });
    const laterBan = draft("g2", { ourBans: ["viktor", "azir", "orianna", "aatrox"] });
    const available = draft("g3");
    const table = materializeRecommendationEvidence(
      buildRecommendationEvidence([phaseOne, laterBan, available], "fly"),
    ).opponentAll;

    expect(table.byChampion.aatrox.picks.opportunities).toBe(2);
    expect(table.byChampion.viktor.picks.opportunities).toBe(2);
  });

  it("keeps bans available after earlier bans but not after Fearless picks", () => {
    const drafts = [
      draft("ban-only", { ourBans: ["aatrox"] }),
      draft("spent", { spentEntering: ["aatrox"] }),
    ];
    const evidence = materializeRecommendationEvidence(
      buildRecommendationEvidence(drafts, "fly"),
    ).opponentAll.byChampion.aatrox;

    expect(evidence.bans.opportunities).toBe(1);
    expect(evidence.bans.count).toBe(0);
  });

  it("rejects historical observations that contradict the opportunity definition", () => {
    expect(() =>
      buildRecommendationEvidence(
        [draft("invalid", { spentEntering: ["aatrox"], opponentPicks: ["aatrox"] })],
        "fly",
      ),
    ).toThrow(/observations exceed defined opportunities/);
  });

  it("uses other opponents for the population prior and retains scope metadata", () => {
    const drafts = [
      draft("fly-g1", { opponentPicks: ["aatrox"] }),
      draft("tl-g1", { opponentId: "tl", opponentPicks: ["azir"], date: "2025-02-01" }),
    ];
    const evidence = buildRecommendationEvidence(drafts, "fly");

    expect(evidence.population.draftCount).toBe(1);
    expect(materializeEvidenceTable(evidence.population).byChampion.aatrox.picks.count).toBe(0);
    expect(evidence.population.dateRange).toEqual({ from: "2025-02-01", to: "2025-02-01" });
    expect(evidence.byPatchAndGame["15.22"][1]?.draftCount).toBe(1);
  });
});