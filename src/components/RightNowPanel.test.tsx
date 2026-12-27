import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createEmptySeries } from "@/lib/fearless/engine";
import type { WinImpact, WinImpactRow } from "@/lib/insights/winImpact";
import type { SeriesState, TendencyPack, TendencyStat } from "@/lib/types";
import { RightNowPanel } from "./RightNowPanel";

function makePack({
  topPicks = [],
  topBans = [],
}: {
  topPicks?: TendencyStat[];
  topBans?: TendencyStat[];
} = {}): TendencyPack {
  return {
    opponentId: "fly",
    patchFilter: "all",
    matchCount: 10,
    dateRange: { from: "2026-01-01", to: "2026-01-10" },
    topPicks,
    topBans,
    blindPriorities: [],
    answersAfterBan: [],
    gameIndexShiftNotes: [],
  };
}

function tendency(
  championId: string,
  count: number,
  sampleSize: number,
  byGameIndex: TendencyStat["byGameIndex"] = {},
): TendencyStat {
  return {
    championId,
    count,
    sampleSize,
    rate: count / sampleSize,
    byGameIndex,
  };
}

function impactRow(
  id: string,
  title: string,
  count: number,
  sampleSize: number,
  lowConfidence = false,
): WinImpactRow {
  return {
    id,
    title,
    detail: "Historical tendency detail.",
    count,
    sampleSize,
    lowConfidence,
    basis: "Game 1 drafts",
  };
}

function makeImpact(rows: WinImpactRow[] = []): WinImpact {
  return { rows, hidden: 0, draftCount: 10 };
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
  const state = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" });
  return {
    ...state,
    activeGameIndex,
    spentChampions,
    lockedGames,
    games: state.games.map((game) =>
      game.gameIndex === activeGameIndex
        ? { ...game, plannedPicks, opponentPicks, priorityBans }
        : game,
    ),
  };
}

function render(
  pack: TendencyPack,
  impact = makeImpact(),
  state = makeState(),
  loading = false,
) {
  return renderToStaticMarkup(
    createElement(RightNowPanel, { pack, impact, state, loading }),
  );
}

describe("RightNowPanel", () => {
  it("skips a C9 pick before ranking opponent pick predictions", () => {
    const markup = render(
      makePack({
        topPicks: [
          tendency("aatrox", 9, 10, { 1: { count: 9, sampleSize: 10, rate: 0.9 } }),
          tendency("azir", 8, 10, { 1: { count: 8, sampleSize: 10, rate: 0.8 } }),
        ],
      }),
      makeImpact(),
      makeState({ plannedPicks: ["aatrox"] }),
    );

    expect(markup).toContain("Expect them to pick Azir");
    expect(markup).not.toContain("Expect them to pick Aatrox");
  });

  it("skips an opponent pick before ranking our ban recommendations", () => {
    const markup = render(
      makePack(),
      makeImpact([
        impactRow("g1-priority", "G1 priority: deny Rumble", 9, 10),
        impactRow("g1-priority", "G1 priority: deny Azir", 8, 10),
      ]),
      makeState({ opponentPicks: ["rumble"] }),
    );

    expect(markup).toContain("Ban Azir");
    expect(markup).not.toContain("Ban Rumble");
  });

  it("skips a champion already banned from opponent pick predictions", () => {
    const markup = render(
      makePack({
        topPicks: [
          tendency("aatrox", 9, 10, { 1: { count: 9, sampleSize: 10, rate: 0.9 } }),
          tendency("azir", 8, 10, { 1: { count: 8, sampleSize: 10, rate: 0.8 } }),
        ],
      }),
      makeImpact(),
      makeState({ priorityBans: ["aatrox"] }),
    );

    expect(markup).toContain("Expect them to pick Azir");
    expect(markup).not.toContain("Expect them to pick Aatrox");
  });

  it("excludes a spent champion from ban tendencies without changing historical evidence", () => {
    const pack = makePack({
      topBans: [
        tendency("rumble", 9, 10, { 2: { count: 9, sampleSize: 10, rate: 0.9 } }),
        tendency("azir", 8, 10, { 2: { count: 8, sampleSize: 10, rate: 0.8 } }),
      ],
    });
    const before = structuredClone(pack);
    const markup = render(pack, makeImpact(), makeState({ activeGameIndex: 2, spentChampions: ["rumble"] }));

    expect(markup).toContain("Expect them to ban Azir");
    expect(markup).not.toContain("Expect them to ban Rumble");
    expect(pack).toEqual(before);
  });

  it("shows no move when every otherwise-solid candidate is unavailable", () => {
    const markup = render(
      makePack({
        topPicks: [tendency("aatrox", 9, 10, { 1: { count: 9, sampleSize: 10, rate: 0.9 } })],
      }),
      makeImpact([impactRow("g1-priority", "G1 priority: deny Azir", 8, 10)]),
      makeState({ plannedPicks: ["aatrox"], priorityBans: ["azir"] }),
    );

    expect(markup).toContain("No high-confidence move surfaced for this game state.");
    expect(markup).not.toContain("Ban Azir");
    expect(markup).not.toContain("Expect them to pick Aatrox");
  });
  it("filters a spent champion from tendency recommendations", () => {
    const markup = render(
      makePack({
        topPicks: [
          tendency("rumble", 7, 10, { 1: { count: 4, sampleSize: 5, rate: 0.8 } }),
          tendency("azir", 6, 10, { 1: { count: 3, sampleSize: 5, rate: 0.6 } }),
        ],
      }),
      makeImpact(),
      makeState({ spentChampions: ["rumble"] }),
    );

    expect(markup).toContain("Expect them to pick Azir");
    expect(markup).not.toContain("Rumble");
    expect(markup).toContain("3/5");
  });

  it("filters a spent Game 1 deny from win impact before falling back to a live tendency", () => {
    const markup = render(
      makePack({
        topPicks: [
          tendency("rumble", 7, 10, { 1: { count: 4, sampleSize: 5, rate: 0.8 } }),
          tendency("azir", 6, 10, { 1: { count: 3, sampleSize: 5, rate: 0.6 } }),
        ],
      }),
      makeImpact([impactRow("g1-priority", "G1 priority: deny Rumble", 4, 5)]),
      makeState({ spentChampions: ["rumble"] }),
    );

    expect(markup).toContain("Expect them to pick Azir");
    expect(markup).not.toContain("Ban Rumble");
    expect(markup).not.toContain("Rumble");
  });

  it("uses the solid Game 1 ban-impact insight ahead of general tendencies", () => {
    const markup = render(
      makePack({
        topPicks: [
          tendency("azir", 8, 10, { 1: { count: 4, sampleSize: 5, rate: 0.8 } }),
        ],
      }),
      makeImpact([impactRow("g1-priority", "G1 priority: deny Rumble", 4, 5)]),
    );

    expect(markup).toContain("Ban Rumble");
    expect(markup).toContain("Game 1 priority deny");
    expect(markup).toContain("4/5");
    expect(markup).not.toContain("Expect them to pick Azir");
  });

  it("does not turn conditional ban-answer insights into direct ban calls", () => {
    const markup = render(
      makePack({ topPicks: [tendency("azir", 1, 2)] }),
      makeImpact([impactRow("ban-answer", "If we ban Rumble, expect Azir", 4, 5)]),
    );

    expect(markup).toContain("No high-confidence move surfaced for this game state.");
    expect(markup).not.toContain("Ban Rumble");
    expect(markup).not.toContain("Expect them to pick Azir");
  });

  it("prefers evidence for the active game and reports that game’s sample", () => {
    const markup = render(
      makePack({
        topPicks: [
          tendency("rumble", 8, 10, { 2: { count: 1, sampleSize: 5, rate: 0.2 } }),
          tendency("azir", 6, 10, { 2: { count: 4, sampleSize: 5, rate: 0.8 } }),
        ],
      }),
      makeImpact(),
      makeState({ activeGameIndex: 2 }),
    );

    expect(markup).toContain("Current series read · Game 2");
    expect(markup).toContain("Expect them to pick Azir");
    expect(markup).toContain("Game 2 pick pattern");
    expect(markup).toContain("4/5");
    expect(markup).not.toContain("Rumble");
  });

  it("uses a clearly labeled all-game tendency only when current-game evidence is not solid", () => {
    const markup = render(
      makePack({
        topBans: [
          tendency("bard", 6, 10, { 2: { count: 1, sampleSize: 4, rate: 0.25 } }),
        ],
      }),
      makeImpact(),
      makeState({ activeGameIndex: 2 }),
    );

    // topBans are the opponent's bans: the call must say they ban Bard, not
    // imply Bard is an expected pick.
    expect(markup).toContain("Expect them to ban Bard");
    expect(markup).not.toContain("Expect them to pick Bard");
    expect(markup).toContain("All-game priority-ban pattern");
    expect(markup).toContain("6/10");
  });

  it("shows the honest fallback when all remaining evidence is below the solid threshold", () => {
    const markup = render(
      makePack({ topPicks: [tendency("azir", 1, 2, { 1: { count: 1, sampleSize: 2, rate: 0.5 } })] }),
    );

    expect(markup).toContain("No high-confidence move surfaced for this game state.");
    expect(markup).not.toContain("Expect them to pick Azir");
  });

  it("does not recommend a new move for a locked active game", () => {
    const markup = render(
      makePack({ topPicks: [tendency("azir", 5, 6, { 2: { count: 4, sampleSize: 5, rate: 0.8 } })] }),
      makeImpact(),
      makeState({ activeGameIndex: 2, lockedGames: [2] }),
    );

    expect(markup).toContain("Game 2 is locked");
    expect(markup).not.toContain("Expect them to pick Azir");
  });

  it("shows a loading skeleton instead of a potentially stale recommendation", () => {
    const markup = render(
      makePack({ topPicks: [tendency("azir", 5, 6, { 1: { count: 4, sampleSize: 5, rate: 0.8 } })] }),
      makeImpact(),
      makeState(),
      true,
    );

    expect(markup).toContain('role="status"');
    expect(markup).not.toContain("Expect them to pick Azir");
  });
});