import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildRecommendationEvidence } from "@/lib/analytics/evidence";
import type { PatchFilter, RecommendationModelConfig } from "@/lib/analytics/models";
import { createEmptySeries } from "@/lib/fearless/engine";
import backtestSummary from "@/lib/data/backtest-summary.json";
import type { HistoricalDraft, SeriesState } from "@/lib/types";
import type { BacktestSummaryArtifact } from "@/lib/data/scout-snapshot";
import { RightNowPanel } from "./RightNowPanel";

function drafts(
  opponentId: string,
  count: number,
  picks: Record<string, number> = {},
  bans: Record<string, number> = {},
  gameIndex: HistoricalDraft["seriesGameIndex"] = 1,
): HistoricalDraft[] {
  return Array.from({ length: count }, (_, index) => ({
    matchId: `${opponentId}-series-${index}-g${gameIndex}`,
    opponentId,
    patch: "15.22",
    date: "2025-11-01",
    seriesGameIndex: gameIndex,
    side: "blue",
    result: index % 2 === 0 ? "win" : "loss",
    ourBans: [],
    opponentBans: Object.entries(bans)
      .filter(([, occurrences]) => index < occurrences)
      .map(([championId]) => championId),
    ourPicks: [],
    opponentPicks: Object.entries(picks)
      .filter(([, occurrences]) => index < occurrences)
      .map(([championId]) => championId),
    spentEntering: [],
  }));
}

function makeState({
  activeGameIndex = 1,
  spentChampions = [],
  lockedGames,
  plannedPicks = [],
  opponentPicks = [],
  priorityBans = [],
}: {
  activeGameIndex?: SeriesState["activeGameIndex"];
  spentChampions?: string[];
  lockedGames?: SeriesState["lockedGames"];
  plannedPicks?: string[];
  opponentPicks?: string[];
  priorityBans?: string[];
} = {}): SeriesState {
  const empty = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" });
  return {
    ...empty,
    activeGameIndex,
    spentChampions,
    lockedGames,
    games: empty.games.map((game) =>
      game.gameIndex === activeGameIndex ? { ...game, plannedPicks, opponentPicks, priorityBans } : game,
    ),
  };
}

function render(
  history: HistoricalDraft[],
  state = makeState(),
  loading = false,
  includeBacktest = false,
  patchFilter: PatchFilter = "all",
  modelConfig: RecommendationModelConfig = {
    method: "nested-chronological-top3-v1",
    pickModel: "opponent-raw",
    banModel: "opponent-raw",
    selectionMetric: "top3-hit-then-mrr-then-simplest",
    selectedFromSeries: 8,
    trainedThrough: "2025-11-01",
  },
) {
  const evidence = buildRecommendationEvidence(history, "fly");
  return renderToStaticMarkup(
    createElement(RightNowPanel, {
      evidence,
      state,
      loading,
      patchFilter,
      modelConfig,
      backtestSummary: includeBacktest ? backtestSummary as BacktestSummaryArtifact : undefined,
    }),
  );
}

describe("RightNowPanel", () => {
  it("shows ranked candidates with game and independent-series denominators", () => {
    const history = [
      ...drafts("fly", 20, { aatrox: 15 }),
      ...drafts("tl", 100, { aatrox: 5 }),
    ];
    const markup = render(history);

    expect(markup).toContain("Highest-ranked opponent picks");
    expect(markup).toContain("Aatrox");
    expect(markup).toContain("Observed 15/20");
    expect(markup).toContain("independently observed in 15/20 series");
    expect(markup).toContain("raw full-game count 15/20");
    expect(markup).toContain("not calibrated");
    expect(markup).toContain("Model evidence: all opponent history (20 games, 20 series)");
  });

  it("renders nested rolling-origin results and correctly labels the historical benchmark", () => {
    const markup = render(drafts("fly", 20, { aatrox: 15 }), makeState(), false, true);
    const selected = backtestSummary.nested.pick.selectedByNestedValidation;
    const simple = backtestSummary.nested.pick.strongestInnerSelectedSimple;

    expect(markup).toContain("Rolling-origin validation");
    expect(markup).toContain(`scored ${selected.top3.hits}/${selected.decisions}`);
    expect(markup).toContain(`${simple.top3.hits}/${simple.decisions}`);
    expect(markup).toContain("previously examined historical data is not an untouched future test");
  });

  it("does not present a rare 3/100 event as the most likely pick", () => {
    const markup = render([
      ...drafts("fly", 100, { aatrox: 3 }),
      ...drafts("tl", 100, { aatrox: 10 }),
    ]);

    expect(markup).toContain("Highest-ranked opponent picks");
    expect(markup).not.toContain("Most likely opponent picks");
    expect(markup).toContain("Observed 3/100");
  });

  it("labels a 3/3 historical observation as limited evidence", () => {
    const markup = render([
      ...drafts("fly", 3, { aatrox: 3 }),
      ...drafts("tl", 100),
    ]);

    expect(markup).toContain("Aatrox");
    expect(markup).toContain("Observed 3/3");
    expect(markup).toContain("wide interval");
    expect(markup).toContain("95% Wilson interval for series incidence");
  });

  it("filters a current pick before ranking and surfaces the next eligible candidate", () => {
    const markup = render(
      drafts("fly", 10, { aatrox: 9, azir: 8 }),
      makeState({ plannedPicks: ["aatrox"] }),
    );

    expect(markup).toContain("Azir");
    expect(markup).not.toContain("Aatrox");
  });

  it("keeps opponent picks and bans as separate outcomes and respects draft legality", () => {
    const markup = render(
      drafts("fly", 10, { aatrox: 9 }, { rumble: 9, azir: 8 }),
      makeState({ opponentPicks: ["rumble"], priorityBans: ["aatrox"] }),
    );

    expect(markup).toContain("Azir");
    expect(markup).not.toContain("Rumble");
    expect(markup).not.toContain("Aatrox");
  });

  it("excludes spent picks and leaves historical evidence unchanged", () => {
    const history = drafts("fly", 10, { rumble: 9, azir: 8 }, { bard: 9 });
    const before = structuredClone(history);
    const markup = render(history, makeState({ activeGameIndex: 2, spentChampions: ["rumble"] }));

    expect(markup).not.toContain("Rumble");
    expect(markup).toContain("Azir");
    expect(history).toEqual(before);
  });

  it("abstains when every candidate is unavailable and suppresses locked-game lists", () => {
    const history = drafts("fly", 10, { aatrox: 9 });
    const unavailable = render(history, makeState({ spentChampions: ["aatrox"] }));
    const locked = render(history, makeState({ lockedGames: [1] }));

    expect(unavailable).toContain("No historically observed champion is currently legal");
    expect(locked).toContain("Game 1 is locked");
    expect(locked).not.toContain("Aatrox");
  });

  it("shows a loading skeleton rather than a stale recommendation", () => {
    const markup = render(drafts("fly", 10, { aatrox: 9 }), makeState(), true);
    expect(markup).toContain('role="status"');
    expect(markup).not.toContain("Aatrox");
  });

  it("keeps the all-patches filter distinct from the target patch", () => {
    const history = [
      ...drafts("fly", 12, { aatrox: 10 }),
      ...drafts("fly", 1, { vayne: 1 }).map((row) => ({ ...row, matchId: `${row.matchId}-new`, patch: "16.1" })),
    ];
    const markup = render(history, makeState(), false, false, "all", {
      method: "nested-chronological-top3-v1",
      pickModel: "patch-shrunk",
      banModel: "patch-shrunk",
      selectionMetric: "top3-hit-then-mrr-then-simplest",
      selectedFromSeries: 8,
      trainedThrough: "2025-11-01",
    });
    expect(markup).toContain("All patches");
    expect(markup).toContain("Model evidence: all opponent history (13 games, 13 series)");
    expect(markup).not.toContain("Model evidence: patch");
    expect(markup).not.toContain("Patch 16.1 · Game 1");
  });
});