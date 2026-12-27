import { describe, expect, it } from "vitest";
import type { HistoricalDraft } from "@/lib/types";
import { createEmptySeries } from "@/lib/fearless/engine";
import { buildRecommendationEvidence } from "./evidence";
import { rankCandidates, recommend } from "./recommend";

function draft(
  matchId: string,
  opponentId: string,
  over: Partial<HistoricalDraft> = {},
): HistoricalDraft {
  return {
    matchId,
    opponentId,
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

function state(over: Partial<ReturnType<typeof createEmptySeries>> = {}) {
  return { ...createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" }), ...over };
}

describe("context-aware recommendations", () => {
  it("does not call 3/100 an expected pick", () => {
    const training = [
      ...Array.from({ length: 100 }, (_, index) =>
        draft(`fly-${index}-g1`, "fly", { opponentPicks: index < 3 ? ["aatrox"] : [] }),
      ),
      ...Array.from({ length: 100 }, (_, index) =>
        draft(`tl-${index}-g1`, "tl", { opponentPicks: index < 10 ? ["aatrox"] : [] }),
      ),
    ];
    const result = recommend(buildRecommendationEvidence(training, "fly"), state(), "pick");
    expect(result.status).toBe("abstain");
    if (result.status === "abstain") expect(result.reason).toBe("insufficient-evidence");
  });

  it("labels a 3/3 preference as limited evidence, not a likely event", () => {
    const training = [
      ...Array.from({ length: 3 }, (_, index) =>
        draft(`fly-${index}-g1`, "fly", { opponentPicks: ["aatrox"] }),
      ),
      ...Array.from({ length: 100 }, (_, index) => draft(`tl-${index}-g1`, "tl")),
    ];
    const result = recommend(buildRecommendationEvidence(training, "fly"), state(), "pick");
    expect(result.status).toBe("recommendation");
    if (result.status === "recommendation") {
      expect(result.candidate.count).toBe(3);
      expect(result.candidate.opportunities).toBe(3);
      expect(result.candidate.disposition).toBe("above-baseline");
      expect(result.candidate.quality).toBe("limited");
      expect(result.candidate.estimatedLikelihood).toBeLessThan(0.5);
    }
  });

  it("ranks a supported 80/100 pattern above a sparse 3/3 pattern", () => {
    const training = [
      ...Array.from({ length: 100 }, (_, index) =>
        draft(`fly-${index}-g1`, "fly", {
          opponentPicks: [
            ...(index < 80 ? ["aatrox"] : []),
            ...(index < 3 ? ["azir"] : []),
          ],
        }),
      ),
      ...Array.from({ length: 500 }, (_, index) =>
        draft(`tl-${index}-g1`, "tl", { opponentPicks: index < 40 ? ["aatrox"] : [] }),
      ),
    ];
    const ranked = rankCandidates(buildRecommendationEvidence(training, "fly"), state(), "pick");
    expect(ranked[0].championId).toBe("aatrox");
    expect(ranked.find((candidate) => candidate.championId === "aatrox")?.estimatedLikelihood)
      .toBeGreaterThan(ranked.find((candidate) => candidate.championId === "azir")!.estimatedLikelihood!);
  });

  it("does not rank a sparse 3/3 candidate above 80/100 when a high population prior favors both", () => {
    const training = [
      ...Array.from({ length: 100 }, (_, index) =>
        draft(`fly-${index}-g1`, "fly", {
          spentEntering: index < 97 ? ["azir"] : [],
          opponentPicks: [
            ...(index < 80 ? ["aatrox"] : []),
            ...(index >= 97 ? ["azir"] : []),
          ],
        }),
      ),
      ...Array.from({ length: 100 }, (_, index) =>
        draft(`tl-${index}-g1`, "tl", { opponentPicks: index < 80 ? ["aatrox", "azir"] : [] }),
      ),
    ];
    const ranked = rankCandidates(buildRecommendationEvidence(training, "fly"), state(), "pick");
    expect(ranked[0].championId).toBe("aatrox");
    expect(ranked.find((candidate) => candidate.championId === "aatrox")?.opportunities).toBe(100);
    expect(ranked.find((candidate) => candidate.championId === "azir")?.opportunities).toBe(3);
  });

  it("filters draft-ineligible champions before ranking and falls back to the next candidate", () => {
    const training = Array.from({ length: 10 }, (_, index) =>
      draft(`fly-${index}-g1`, "fly", {
        opponentPicks: index < 9 ? ["aatrox", "azir"] : ["azir"],
      }),
    );
    const selected = state({
      games: state().games.map((game) =>
        game.gameIndex === 1 ? { ...game, plannedPicks: ["aatrox"] } : game,
      ),
    });
    const result = recommend(buildRecommendationEvidence(training, "fly"), selected, "pick");
    expect(result.status).toBe("recommendation");
    if (result.status === "recommendation") expect(result.candidate.championId).toBe("azir");
  });

  it("abstains for a locked game and when every candidate is unavailable", () => {
    const training = Array.from({ length: 10 }, (_, index) =>
      draft(`fly-${index}-g1`, "fly", { opponentPicks: ["aatrox"] }),
    );
    const evidence = buildRecommendationEvidence(training, "fly");
    const locked = state({ lockedGames: [1] });
    const unavailable = state({ spentChampions: ["aatrox"] });

    expect(recommend(evidence, locked, "pick")).toMatchObject({ status: "abstain", reason: "locked" });
    expect(recommend(evidence, unavailable, "pick")).toMatchObject({
      status: "abstain",
      reason: "no-eligible-candidates",
    });
  });

  it("refuses evidence from a different selected opponent", () => {
    const evidence = buildRecommendationEvidence(
      [draft("fly-g1", "fly", { opponentPicks: ["aatrox"] })],
      "fly",
    );
    expect(recommend(evidence, state({ opponentId: "tl" }), "pick")).toMatchObject({
      status: "abstain",
      reason: "opponent-mismatch",
    });
  });

  it("abstains when loaded evidence is from an unsupported methodology version", () => {
    const evidence = buildRecommendationEvidence(
      [draft("fly-g1", "fly", { opponentPicks: ["aatrox"] })],
      "fly",
    );
    const staleEvidence = { ...evidence, method: "unsupported-v0" };
    expect(recommend(staleEvidence, state(), "pick")).toMatchObject({
      status: "abstain",
      reason: "methodology-mismatch",
    });
  });

  it("shrinks sparse patch-game evidence toward broader opponent evidence", () => {
    const training = [
      ...Array.from({ length: 50 }, (_, index) =>
        draft(`fly-${index}-g1`, "fly", { opponentPicks: index < 40 ? ["aatrox"] : [] }),
      ),
      draft("fly-specific-g3", "fly", {
        patch: "15.23",
        seriesGameIndex: 3,
        opponentPicks: [],
      }),
      ...Array.from({ length: 50 }, (_, index) => draft(`tl-${index}-g1`, "tl")),
    ];
    const result = recommend(
      buildRecommendationEvidence(training, "fly"),
      state({ activeGameIndex: 3, patch: "15.23" }),
      "pick",
    );
    expect(result.status).toBe("recommendation");
    if (result.status === "recommendation") {
      expect(result.candidate.evidenceLevel).toBe("opponent-patch-game");
      expect(result.candidate.count).toBe(0);
      expect(result.candidate.estimatedLikelihood).toBeGreaterThan(0.5);
      expect(result.candidate.quality).toBe("limited");
    }
  });

  it("is deterministic for ties and reports raw and adjusted rates", () => {
    const training = Array.from({ length: 10 }, (_, index) =>
      draft(`fly-${index}-g1`, "fly", {
        opponentPicks: index < 8 ? ["azir"] : [],
        ourBans: index < 2 ? ["azir"] : [],
      }),
    );
    const evidence = buildRecommendationEvidence(training, "fly");
    const first = rankCandidates(evidence, state(), "pick");
    const second = rankCandidates(evidence, state(), "pick");
    expect(first.map((candidate) => candidate.championId)).toEqual(second.map((candidate) => candidate.championId));
    expect(first[0].rawCount).toBe(8);
    expect(first[0].rawOpportunities).toBe(10);
    expect(first[0].opportunities).toBe(8);
    expect(first.every((candidate) => Number.isFinite(candidate.estimatedLikelihood))).toBe(true);
  });
});