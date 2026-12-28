import { describe, expect, it } from "vitest";
import type { HistoricalDraft } from "@/lib/types";
import {
  BACKTEST_MODELS,
  nestedWalkForwardDecisions,
  runNestedChronologicalBacktest,
  runWalkForwardBacktest,
  seriesIdFor,
  summarizeModel,
  walkForwardDecisions,
  nestedValidationGroups,
} from "./backtest";
import type { BacktestPrediction, WalkForwardDecision } from "./backtest";
import { SIMPLE_BASELINE_IDS } from "./models";

function draft(
  matchId: string,
  date: string,
  seriesGameIndex: 1 | 2,
  over: Partial<HistoricalDraft> = {},
): HistoricalDraft {
  return {
    matchId,
    opponentId: "fly",
    patch: "15.22",
    date,
    seriesGameIndex,
    side: "blue",
    result: "win",
    ourBans: [],
    opponentBans: [],
    ourPicks: [],
    opponentPicks: ["aatrox"],
    spentEntering: [],
    ...over,
  };
}

function prediction(
  rankedChampionIds: string[],
  callChampionId: string | null,
  probabilities: BacktestPrediction["probabilities"] = [],
): BacktestPrediction {
  return { rankedChampionIds, callChampionId, probabilities };
}

function decision(over: Partial<WalkForwardDecision> = {}): WalkForwardDecision {
  const outputs = Object.fromEntries(
    BACKTEST_MODELS.map((model) => [model, prediction(["aatrox", "azir"], null, [
      { championId: "aatrox", estimate: 0.4 },
      { championId: "azir", estimate: 0.1 },
    ])]),
  ) as Record<(typeof BACKTEST_MODELS)[number], BacktestPrediction>;
  return {
    seriesId: "series",
    date: "2025-01-01",
    opponentId: "fly",
    gameIndex: 1,
    trainingSeriesIds: [],
    trainingMatchIds: [],
    actualPickIds: ["aatrox"],
    actualBanIds: ["azir"],
    picks: outputs,
    bans: outputs,
    ...over,
  };
}

describe("chronological series walk-forward evaluation", () => {
  it("groups game rows into their parent series", () => {
    expect(seriesIdFor(draft("series-42-g3", "2025-01-01", 2))).toBe("series-42");
  });

  it("holds out the whole target series and only exposes its earlier games in-series", () => {
    const history = [
      draft("old-g1", "2025-01-01", 1, { opponentPicks: ["aatrox"] }),
      draft("old-g2", "2025-01-01", 2, { opponentPicks: ["azir"] }),
      draft("same-day-g1", "2025-01-02", 1, { opponentId: "tl" }),
      draft("same-date-g1", "2025-01-03", 1, { opponentId: "tl" }),
      draft("target-g1", "2025-01-03", 1, { opponentPicks: ["viktor"] }),
      draft("target-g2", "2025-01-03", 2, { opponentPicks: ["orianna"] }),
      draft("future-g1", "2025-01-04", 1, { opponentPicks: ["syndra"] }),
    ];
    const decisions = walkForwardDecisions(history, ["target"], 10);
    const gameOne = decisions.find((row) => row.gameIndex === 1)!;
    const gameTwo = decisions.find((row) => row.gameIndex === 2)!;

    expect(gameOne.trainingSeriesIds).toEqual(["old", "same-day"]);
    expect(gameOne.trainingSeriesIds).not.toContain("same-date");
    expect(gameOne.trainingMatchIds).not.toContain("target-g1");
    expect(gameOne.trainingMatchIds).not.toContain("future-g1");
    expect(gameTwo.trainingMatchIds).toContain("target-g1");
    expect(gameTwo.trainingMatchIds).not.toContain("target-g2");
    expect(gameTwo.trainingMatchIds).not.toContain("future-g1");
  });

  it("uses identical legal champion candidate sets for each model and target", () => {
    const history = [
      draft("train-a-g1", "2025-01-01", 1, { opponentPicks: ["aatrox", "azir"] }),
      draft("train-b-g1", "2025-01-02", 1, { opponentPicks: ["aatrox", "orianna"] }),
      draft("target-g1", "2025-01-03", 1, { opponentPicks: ["viktor"] }),
    ];
    const row = walkForwardDecisions(history, ["target"])[0];
    const pickSets = BACKTEST_MODELS.map((model) => row.picks[model].rankedChampionIds);
    const banSets = BACKTEST_MODELS.map((model) => row.bans[model].rankedChampionIds);

    expect(pickSets.every((set) => JSON.stringify(set) === JSON.stringify(pickSets[0]))).toBe(true);
    expect(banSets.every((set) => JSON.stringify(set) === JSON.stringify(banSets[0]))).toBe(true);
  });

  it("counts top-k hits, duplicate actual champions, abstentions, and MRR consistently", () => {
    const first = decision({
      picks: Object.fromEntries(
        BACKTEST_MODELS.map((model) => [model, prediction(["aatrox", "azir"], null, [
          { championId: "aatrox", estimate: 0.8 },
          { championId: "azir", estimate: 0.2 },
        ])]),
      ) as WalkForwardDecision["picks"],
      actualPickIds: ["aatrox", "aatrox"],
    });
    const second = decision({
      seriesId: "other",
      picks: Object.fromEntries(
        BACKTEST_MODELS.map((model) => [model, prediction(["azir", "aatrox"], "azir", [
          { championId: "azir", estimate: 0.2 },
          { championId: "aatrox", estimate: 0.8 },
        ])]),
      ) as WalkForwardDecision["picks"],
      actualPickIds: ["aatrox"],
    });
    const metrics = summarizeModel([first, second], "pick", "hierarchical");

    expect(metrics.decisions).toBe(2);
    expect(metrics.top1).toMatchObject({ hits: 1, rate: 0.5 });
    expect(metrics.top3.hits).toBe(2);
    expect(metrics.precisionAt3).toBe(0.5);
    expect(metrics.meanReciprocalRank).toBe(0.75);
    expect(metrics.callCoverage).toBe(0.5);
    expect(metrics.headlinePrecision).toBe(0);
    expect(metrics.brier.candidateObservations).toBe(4);
  });

  it("is reproducible and reports empty periods without fabricated metrics", () => {
    const history = Array.from({ length: 15 }, (_, index) =>
      draft(`series-${index}-g1`, new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10), 1, {
        opponentPicks: [index % 2 === 0 ? "aatrox" : "azir"],
      }),
    );
    const first = runWalkForwardBacktest(history);
    const second = runWalkForwardBacktest(history);

    expect(first).toEqual(second);
    expect(first.method).toBe("previously-inspected-chronological-series-holdout-v1");
    expect(first.data.series).toBe(15);
    expect(first.test.pick.hierarchical.decisions).toBeGreaterThan(0);
    expect(first.validationBrierByPriorStrength).toHaveProperty("10");
    expect(first.test.pick.hierarchical.top1.seriesBootstrap95).not.toBeNull();
  });

  it("keeps nested outer decisions strictly later than all same-day and future series", () => {
    const history = [
      draft("early-g1", "2025-01-01", 1, { opponentPicks: ["aatrox"] }),
      draft("same-day-g1", "2025-01-03", 1, { opponentPicks: ["azir"] }),
      draft("target-g1", "2025-01-03", 1, { opponentPicks: ["viktor"] }),
      draft("future-g1", "2025-01-04", 1, { opponentPicks: ["syndra"] }),
    ];
    const rows = nestedWalkForwardDecisions(history, ["target"]);

    expect(rows).toHaveLength(1);
    expect(rows[0].trainingSeriesIds).toEqual(["early"]);
    expect(rows[0].trainingMatchIds).not.toContain("same-day-g1");
    expect(rows[0].trainingMatchIds).not.toContain("target-g1");
    expect(rows[0].trainingMatchIds).not.toContain("future-g1");
  });

  it("selects models chronologically and reports paired series-level metrics reproducibly", () => {
    const history = Array.from({ length: 6 }, (_, index) => draft(
      `nested-${index}-g1`,
      new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10),
      1,
      { opponentPicks: [index % 2 === 0 ? "aatrox" : "azir"], opponentBans: [index % 2 === 0 ? "orianna" : "viktor"] },
    ));
    const result = runNestedChronologicalBacktest(history, 2, 2);
    const rerun = runNestedChronologicalBacktest(history, 2, 2);

    expect(result).toEqual(rerun);
    expect(result.method).toBe("nested-rolling-origin-series-v1");
    expect(result.primaryMetric).toBe("top3-hit-rate");
    expect(result.outerSeries).toBe(4);
    expect(result.pick.selectedByNestedValidation.decisions).toBeGreaterThan(0);
    expect(result.pick.pairedVsInnerSelectedSimple.top3.series).toBe(4);
    expect(result.deploymentModelConfig.selectedFromSeries).toBe(2);
    expect(SIMPLE_BASELINE_IDS).toContain(result.deploymentModelConfig.pickModel);
    expect(SIMPLE_BASELINE_IDS).toContain(result.deploymentModelConfig.banModel);
    expect(result.deploymentModelConfig.trainedThrough).toBe("2025-01-06");
  });
});
describe("nested selection history", () => {
  it("excludes same-day series from inner model selection even when they sort earlier", () => {
    const groups = [
      { id: "a", date: "2026-01-01" },
      { id: "b", date: "2026-01-02" },
      { id: "c", date: "2026-01-03" },
      { id: "d", date: "2026-01-03" },
      { id: "e", date: "2026-01-03" },
      { id: "f", date: "2026-01-04" },
    ];
    expect(nestedValidationGroups(groups, 4, 8).map((group) => group.id)).toEqual(["a", "b"]);
    expect(nestedValidationGroups(groups, 5, 8).map((group) => group.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(nestedValidationGroups(groups, 5, 2).map((group) => group.id)).toEqual(["d", "e"]);
    expect(nestedValidationGroups(groups, 9, 2)).toEqual([]);
  });
});
