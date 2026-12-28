import { describe, expect, it } from "vitest";
import { createEmptySeries } from "@/lib/fearless/engine";
import type { HistoricalDraft, SeriesState } from "@/lib/types";
import { buildRecommendationEvidence } from "./evidence";
import { rankByModel } from "./models";

function draft(
  matchId: string,
  opponentId: string,
  date: string,
  patch: string,
  pick?: string,
  spentEntering: string[] = [],
): HistoricalDraft {
  return {
    matchId,
    opponentId,
    patch,
    date,
    seriesGameIndex: 1,
    side: "blue",
    result: "win",
    ourBans: [],
    opponentBans: [],
    ourPicks: [],
    opponentPicks: pick ? [pick] : [],
    spentEntering,
  };
}

function state(over: Partial<SeriesState> = {}): SeriesState {
  return { ...createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "16.1" }), ...over };
}

describe("predefined recommendation model ablations", () => {
  it("ranks event likelihood above a rare 3/100 event and a sparse contextual 1/1", () => {
    const history = [
      ...Array.from({ length: 100 }, (_, index) => draft(
        `fly-${index}-g1`, "fly", `2025-01-${String((index % 28) + 1).padStart(2, "0")}`, "15.1",
        index < 3 ? "aatrox" : index < 83 ? "azir" : undefined,
      )),
      ...Array.from({ length: 100 }, (_, index) => draft(
        `tl-${index}-g1`, "tl", `2024-01-${String((index % 28) + 1).padStart(2, "0")}`, "15.1",
      )),
      draft("fly-context-g1", "fly", "2025-02-01", "16.1", "vayne"),
    ];
    const ranking = rankByModel(buildRecommendationEvidence(history, "fly"), state(), "pick", "opponent-raw", { patchFilter: "all" });

    expect(ranking.shortlist[0]?.championId).toBe("azir");
    expect(ranking.ranked.findIndex((row) => row.championId === "aatrox")).toBeGreaterThan(0);
    expect(ranking.ranked.find((row) => row.championId === "vayne")?.score).toBeLessThan(0.5);
  });

  it("keeps patch-specific observations partially pooled toward non-overlapping other patches", () => {
    const history = [
      ...Array.from({ length: 10 }, (_, index) => draft(`fly-old-${index}-g1`, "fly", `2024-01-${String(index + 1).padStart(2, "0")}`, "15.1", index < 8 ? "aatrox" : undefined)),
      draft("fly-new-g1", "fly", "2025-01-01", "16.1", "vayne"),
      ...Array.from({ length: 10 }, (_, index) => draft(`tl-old-${index}-g1`, "tl", `2023-01-${String(index + 1).padStart(2, "0")}`, "15.1", index < 2 ? "vayne" : undefined)),
    ];
    const evidence = buildRecommendationEvidence(history, "fly");
    const patchRanking = rankByModel(evidence, state(), "pick", "patch-shrunk", { patchFilter: "16.1" });

    expect(patchRanking.shortlist[0]?.championId).toBe("aatrox");
    expect(patchRanking.ranked.find((row) => row.championId === "vayne")).toMatchObject({
      seriesCount: 1,
      seriesOpportunities: 1,
      quality: "limited",
    });
    expect(patchRanking.ranked.find((row) => row.championId === "vayne")?.score).toBeLessThan(
      patchRanking.ranked.find((row) => row.championId === "aatrox")?.score ?? 0,
    );
    const allPatchRanking = rankByModel(evidence, state(), "pick", "patch-shrunk", { patchFilter: "all" });
    expect(allPatchRanking.patchFilter).toBe("all");
    expect(allPatchRanking.shortlist[0]?.championId).toBe("aatrox");
  });

  it("preserves the published disposition-first order so ablations differ from posterior-mean ranking", () => {
    const history = [
      ...Array.from({ length: 20 }, (_, index) => draft(
        `fly-${index}-g1`, "fly", `2025-02-${String((index % 28) + 1).padStart(2, "0")}`, "15.1",
        index < 7 ? "common" : index < 11 ? "distinct" : undefined,
      )),
      ...Array.from({ length: 100 }, (_, index) => draft(
        `tl-${index}-g1`, "tl", `2024-01-${String((index % 28) + 1).padStart(2, "0")}`, "15.1",
        index < 40 ? "common" : undefined,
      )),
    ];
    const evidence = buildRecommendationEvidence(history, "fly");
    const published = rankByModel(evidence, state(), "pick", "hierarchical-v1", { patchFilter: "all" });
    const byMean = rankByModel(evidence, state(), "pick", "hierarchical-posterior-mean", { patchFilter: "all" });

    expect(published.ranked[0]?.championId).toBe("distinct");
    expect(byMean.ranked[0]?.championId).toBe("common");
    expect(new Set(byMean.ranked.map((row) => row.championId)).size).toBe(byMean.ranked.length);
  });

  it("separates a high-likelihood shortlist from opponent-specific watchlist signals", () => {
    const history = [
      ...Array.from({ length: 100 }, (_, index) => draft(`fly-${index}-g1`, "fly", `2025-01-${String((index % 28) + 1).padStart(2, "0")}`, "15.1", index < 50 ? "popular" : index < 20 + 50 ? "distinctive" : undefined)),
      ...Array.from({ length: 200 }, (_, index) => draft(`tl-${index}-g1`, "tl", `2024-01-${String((index % 28) + 1).padStart(2, "0")}`, "15.1", index < 100 ? "popular" : undefined)),
    ];
    const ranking = rankByModel(buildRecommendationEvidence(history, "fly"), state(), "pick", "opponent-raw", { patchFilter: "all" });

    expect(ranking.shortlist[0]?.championId).toBe("popular");
    expect(ranking.watchlist.map((candidate) => candidate.championId)).toContain("distinctive");
    expect(ranking.watchlist.map((candidate) => candidate.championId)).not.toContain("popular");
  });

  it("filters current selections before ranking and preserves a lower legal candidate", () => {
    const history = Array.from({ length: 10 }, (_, index) => draft(
      `fly-${index}-g1`, "fly", `2025-01-${String(index + 1).padStart(2, "0")}`, "16.1",
      index < 9 ? "aatrox" : "azir",
    ));
    const empty = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "16.1" });
    const draftState: SeriesState = {
      ...empty,
      games: empty.games.map((game) => game.gameIndex === 1 ? { ...game, plannedPicks: ["aatrox"] } : game),
    };
    const ranking = rankByModel(buildRecommendationEvidence(history, "fly"), draftState, "pick", "opponent-raw", { patchFilter: "16.1" });

    expect(ranking.shortlist[0]?.championId).toBe("azir");
    expect(ranking.ranked.map((row) => row.championId)).not.toContain("aatrox");
  });

  it("exposes adjusted denominators but does not mislabel them as pre-ban probability", () => {
    const history = [
      draft("fly-picked-g1", "fly", "2025-01-01", "16.1", "aatrox"),
      draft("fly-spent-g1", "fly", "2025-01-02", "16.1", undefined, ["aatrox"]),
    ];
    const ranking = rankByModel(buildRecommendationEvidence(history, "fly"), state(), "pick", "opponent-pre-draft", { patchFilter: "all" });
    const aatrox = ranking.ranked.find((row) => row.championId === "aatrox");

    expect(aatrox).toMatchObject({ count: 1, opportunities: 1, rawCount: 1, rawOpportunities: 2 });
    expect(aatrox?.scoreDefinition).toContain("not a pre-ban prediction");
    expect(aatrox?.probabilityComparable).toBe(false);
  });
});