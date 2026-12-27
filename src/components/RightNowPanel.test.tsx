import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildRecommendationEvidence } from "@/lib/analytics/evidence";
import { createEmptySeries } from "@/lib/fearless/engine";
import backtestSummary from "@/lib/data/backtest-summary.json";
import type { HistoricalDraft, SeriesState } from "@/lib/types";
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
) {
  const evidence = buildRecommendationEvidence(history, "fly");
  return renderToStaticMarkup(
    createElement(RightNowPanel, {
      evidence,
      state,
      loading,
      backtestSummary: includeBacktest ? backtestSummary : undefined,
    }),
  );
}

describe("RightNowPanel", () => {
  it("shows observed and availability-adjusted counts, interval, context, and limitations", () => {
    const history = [
      ...drafts("fly", 20, { aatrox: 15 }),
      ...drafts("tl", 100, { aatrox: 5 }),
    ];
    const markup = render(history);

    expect(markup).toContain("Pick pattern: Aatrox");
    expect(markup).toContain("15/20 eligible");
    expect(markup).toContain("raw 15/20");
    expect(markup).toContain("Beta-smoothed estimate · 95% Wilson interval for observed rate");
    expect(markup).toContain("Other C9 matchups · population baseline");
    expect(markup).toContain("Opponent-specific · Patch 15.22 · Game 1");
    expect(markup).toContain("not a calibrated forecast");
  });

  it("renders the generated held-out results and its simple baseline comparison", () => {
    const markup = render(drafts("fly", 20, { aatrox: 15 }), makeState(), false, true);
    const hierarchical = backtestSummary.result.test.pick.hierarchical;
    const opponent = backtestSummary.result.test.pick.opponent;

    expect(markup).toContain("Historical validation · untouched test");
    expect(markup).toContain("Untouched test top-1 hit rate");
    expect(markup).toContain(
      `Hierarchical top-1: ${hierarchical.top1.hits}/${hierarchical.decisions}`,
    );
    expect(markup).toContain(
      `Opponent-frequency baseline: ${opponent.top1.hits}/${opponent.decisions}`,
    );
    expect(markup).toContain(`${hierarchical.headlineHits}/${hierarchical.headlineCalls} matched the held-out game`);
  });

  it("abstains rather than presenting a 3/100 observation as an expected pick", () => {
    const markup = render([
      ...drafts("fly", 100, { aatrox: 3 }),
      ...drafts("tl", 100, { aatrox: 10 }),
    ]);

    expect(markup).toContain("No remaining champion has a sufficiently distinct opponent-specific pattern.");
    expect(markup).not.toContain("Pick pattern: Aatrox");
  });

  it("labels a 3/3 historical preference as limited and not likely", () => {
    const markup = render([
      ...drafts("fly", 3, { aatrox: 3 }),
      ...drafts("tl", 100),
    ]);

    expect(markup).toContain("Pick pattern: Aatrox");
    expect(markup).toContain("3/3 eligible");
    expect(markup).toContain("wide interval");
    expect(markup).toContain("not a likely-event claim");
  });

  it("filters a current pick before ranking and surfaces the next eligible candidate", () => {
    const markup = render(
      drafts("fly", 10, { aatrox: 9, azir: 8 }),
      makeState({ plannedPicks: ["aatrox"] }),
    );

    expect(markup).toContain("Pick pattern: Azir");
    expect(markup).not.toContain("Pick pattern: Aatrox");
  });

  it("keeps opponent picks and bans as separate outcomes and respects draft legality", () => {
    const markup = render(
      drafts("fly", 10, { aatrox: 9 }, { rumble: 9, azir: 8 }),
      makeState({ opponentPicks: ["rumble"], priorityBans: ["aatrox"] }),
    );

    expect(markup).toContain("Ban pattern: Azir");
    expect(markup).not.toContain("Ban pattern: Rumble");
    expect(markup).not.toContain("Pick pattern: Aatrox");
    expect(markup).not.toContain("Ban Aatrox");
  });

  it("excludes spent picks and leaves historical evidence unchanged", () => {
    const history = drafts("fly", 10, { rumble: 9, azir: 8 }, { bard: 9 });
    const before = structuredClone(history);
    const markup = render(history, makeState({ activeGameIndex: 2, spentChampions: ["rumble"] }));

    expect(markup).not.toContain("Pick pattern: Rumble");
    expect(markup).toContain("Pick pattern: Azir");
    expect(history).toEqual(before);
  });

  it("abstains when every candidate is unavailable and when the game is locked", () => {
    const history = drafts("fly", 10, { aatrox: 9 });
    const unavailable = render(history, makeState({ spentChampions: ["aatrox"] }));
    const locked = render(history, makeState({ lockedGames: [1] }));

    expect(unavailable).toContain("No historically observed champion is currently legal");
    expect(locked).toContain("Game 1 is locked");
    expect(locked).not.toContain("Pick pattern: Aatrox");
  });

  it("shows a loading skeleton rather than a stale recommendation", () => {
    const markup = render(drafts("fly", 10, { aatrox: 9 }), makeState(), true);
    expect(markup).toContain('role="status"');
    expect(markup).not.toContain("Pick pattern: Aatrox");
  });
});