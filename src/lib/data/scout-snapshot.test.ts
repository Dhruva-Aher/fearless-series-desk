import { describe, expect, it } from "vitest";
import type { HistoricalDraft } from "@/lib/types";
import {
  buildOpponentScoutSummaries,
  buildScoutSnapshot,
  scoutSnapshotApiPayload,
} from "./scout-snapshot";

function draft(patch: string, seriesGameIndex: 1 | 3, championId: string): HistoricalDraft {
  return {
    matchId: `${patch}-${seriesGameIndex}`,
    opponentId: "fly",
    patch,
    date: "2025-01-01",
    seriesGameIndex,
    side: "blue",
    result: "win",
    ourBans: [],
    opponentBans: [],
    ourPicks: [championId],
    opponentPicks: [championId],
    spentEntering: [],
  };
}


describe("aggregate GRID snapshot", () => {
  it("precomputes all-patch and patch-specific summaries", () => {
    const drafts = [draft("15.1", 1, "viktor"), draft("15.2", 3, "viktor")];
    const summaries = buildOpponentScoutSummaries("fly", drafts);

    expect(summaries.all.pack.matchCount).toBe(2);
    expect(summaries["15.1"].pack.matchCount).toBe(1);
    expect(summaries["15.2"].pack.matchCount).toBe(1);
    expect(summaries["15.1"].winImpact.draftCount).toBe(1);
    expect(summaries["15.2"].selfScout.draftCount).toBe(1);
  });

  it("serializes only derived summaries and exposes the selected matchup", () => {
    const snapshot = buildScoutSnapshot(
      [{ opponentId: "fly", drafts: [draft("15.1", 1, "viktor")] }],
      { viktor: "Viktor" },
      "2026-12-25",
      20,
    );
    const payload = scoutSnapshotApiPayload(snapshot, "fly");
    const serialized = JSON.stringify(snapshot);

    expect(snapshot.totalGames).toBe(1);
    expect(snapshot.scope).toContain("not the full league-wide dataset");
    expect(payload?.source).toBe("aggregate-snapshot");
    expect(payload?.summaries.all.pack.opponentId).toBe("fly");
    expect(snapshot.recommendationDataset.method).toBe("fearless-opportunity-counts-v3");
    expect(payload?.recommendationEvidence.method).toBe("fearless-opportunity-counts-v3");
    expect(payload?.recommendationEvidence.population.draftCount).toBe(0);
    expect(payload?.recommendationPriorStrength).toBe(20);
    expect(payload?.summaries.all.recommendationPriorStrength).toBe(20);
    expect(serialized).not.toMatch(/"(?:matchId|ourPicks|opponentPicks|ourBans|opponentBans|spentEntering)"/);
    expect(serialized).not.toContain('"drafts"');
    expect(serialized).not.toContain('"players"');
    expect(scoutSnapshotApiPayload(snapshot, "unknown")).toBeNull();
  });
});