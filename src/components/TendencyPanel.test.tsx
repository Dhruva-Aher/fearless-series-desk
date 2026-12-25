import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { emptyScoutSummary } from "@/lib/data/scout-snapshot";
import type { SeriesState, TendencyPack, TendencyStat } from "@/lib/types";
import { OnePager } from "./OnePager";
import { TendencyPanel } from "./TendencyPanel";

function stat(
  championId: string,
  count: number,
  sampleSize: number,
  byGameIndex: TendencyStat["byGameIndex"] = {},
): TendencyStat {
  return { championId, count, sampleSize, rate: count / sampleSize, byGameIndex };
}

function samplePack(): TendencyPack {
  return {
    opponentId: "fly",
    patchFilter: "all",
    matchCount: 19,
    dateRange: { from: "2025-01-01", to: "2025-01-19" },
    topBans: [
      ...["aatrox", "renekton", "ornn", "ksante", "jayce", "gnar"].map((id) =>
        stat(id, 1, 6),
      ),
      stat("ahri", 2, 4),
      stat("azir", 3, 5),
    ],
    topPicks: [
      stat("jinx", 9, 19, {
        1: { count: 2, sampleSize: 6, rate: 2 / 6 },
        3: { count: 1, sampleSize: 4, rate: 1 / 4 },
        4: { count: 2, sampleSize: 4, rate: 2 / 4 },
        5: { count: 4, sampleSize: 5, rate: 4 / 5 },
      }),
      stat("viktor", 2, 4),
    ],
    blindPriorities: [stat("orianna", 2, 4), stat("sylas", 3, 5)],
    answersAfterBan: [
      {
        bannedChampionId: "hidden-answer-ban",
        answerChampionId: "hidden-answer",
        count: 1,
        sampleSize: 5,
        rate: 1 / 5,
      },
      {
        bannedChampionId: "low-answer-ban",
        answerChampionId: "low-answer",
        count: 2,
        sampleSize: 4,
        rate: 2 / 4,
      },
      {
        bannedChampionId: "solid-answer-ban",
        answerChampionId: "solid-answer",
        count: 3,
        sampleSize: 5,
        rate: 3 / 5,
      },
    ],
    gameIndexShiftNotes: ["Unstructured shift note contains 91% without both samples."],
  };
}

function sampleState(): SeriesState {
  return {
    format: "Bo5",
    opponentId: "fly",
    patch: "15.22",
    spentChampions: [],
    lockedGames: [],
    games: [],
    activeGameIndex: 5,
  };
}

describe("TendencyPanel confidence labels", () => {
  it("filters hidden stats before the list limit and labels low-confidence evidence", () => {
    const html = renderToStaticMarkup(
      createElement(TendencyPanel, { pack: samplePack() }),
    );

    expect(html).not.toContain("Aatrox");
    expect(html).toContain("Ahri");
    expect(html).toContain("Azir");
    expect(html).toContain("Low confidence");
    expect(html).not.toContain("hidden-answer");
    expect(html).not.toContain("Unstructured shift note");
    expect(html).toContain("2/4");
    expect(html).toContain("3/5");
  });

  it("shows later-game comparisons only with adequate evidence and both sample sizes", () => {
    const html = renderToStaticMarkup(
      createElement(TendencyPanel, { pack: samplePack() }),
    );

    expect(html).not.toContain("G3 1/4");
    expect(html).toContain("G4 2/4");
    expect(html).toContain("G5 4/5");
    expect(html).toContain("G1 2/6");
    expect(html).toContain("G3–5 7/13");
  });

  it("keeps printed tendency labels and shifts confidence-aware", () => {
    const summary = emptyScoutSummary("fly", "all");
    const html = renderToStaticMarkup(
      createElement(OnePager, {
        state: sampleState(),
        pack: samplePack(),
        impact: summary.winImpact,
        scout: summary.selfScout,
        provenance: "Official GRID aggregate snapshot · 2026-12-25",
        scope: "C9 games against tracked opponents only.",
      }),
    );

    expect(html).not.toContain("Aatrox");
    expect(html).toContain("Ahri");
    expect(html).toContain("2/4, 50%");
    expect(html).toContain("Low confidence");
    expect(html).toContain("G1 2/6 (33%)");
    expect(html).toContain("G3–5 7/13 (54%)");
    expect(html).not.toContain("Unstructured shift note");
  });
});