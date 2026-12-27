import { describe, expect, it } from "vitest";
import type { HistoricalDraft } from "@/lib/types";
import { buildTendencyShifts } from "@/lib/insights/tendencyShifts";
import { computeTendencyPack } from "./compute";

/**
 * Minimal fixture using the independently verified FlyQuest counts: Viktor is
 * in 1/10 Game 1 drafts and 3/13 Game 3+ drafts, outside the Game 1 top eight.
 */
function flyViktorDrafts(viktorLaterCount: number): HistoricalDraft[] {
  // Game 1 opens with nothing spent; a Game 3 draft enters with the two
  // earlier games' picks spent (none of them Viktor, who is picked in G3).
  const spentBeforeGame3 = ["ksante", "sejuani", "orianna", "varus", "nautilus", "renekton", "maokai", "syndra", "ezreal", "braum"];
  const draft = (game: 1 | 3, i: number, opponentPicks: string[]): HistoricalDraft => ({
    matchId: `g${game}-${i}`,
    opponentId: "fly",
    patch: "15.1",
    date: "2025-01-01",
    seriesGameIndex: game,
    side: "blue",
    opponentBans: [],
    ourBans: [],
    opponentPicks,
    ourPicks: [],
    result: "win",
    spentEntering: game === 1 ? [] : spentBeforeGame3,
  });
  const busier = ["rumble", "vi", "azir", "kaisa", "rell", "gnar", "ahri", "jinx"];
  return [
    ...Array.from({ length: 10 }, (_, i) =>
      draft(1, i, [...(i < 2 ? busier : []), ...(i === 2 ? ["viktor"] : [])]),
    ),
    ...Array.from({ length: 13 }, (_, i) =>
      draft(3, i, i < viktorLaterCount ? ["viktor"] : []),
    ),
  ];
}

function flyViktorPack(viktorLaterCount: number) {
  return computeTendencyPack("fly", "all", flyViktorDrafts(viktorLaterCount));
}

function viktorShiftNote(viktorLaterCount: number): string | undefined {
  return flyViktorPack(viktorLaterCount).gameIndexShiftNotes.find((n) =>
    n.startsWith("Fearless shift: Viktor"),
  );
}

describe("Game 1 comparison for a champion outside the Game 1 top 8", () => {
  it("keeps FlyQuest Viktor's verified 1/10 Game 1 rate instead of treating it as 0%", () => {
    const pack = flyViktorPack(3);
    const viktor = pack.topPicks.find((row) => row.championId === "viktor");

    expect(viktor?.byGameIndex[1]).toMatchObject({ count: 1, sampleSize: 10, rate: 0.1 });
    expect(viktorShiftNote(3)).toBeUndefined();
    expect(buildTendencyShifts(pack.topPicks).some((shift) => shift.championId === "viktor")).toBe(
      false,
    );
  });

  it("states the real Game 1 rate when the rise does qualify", () => {
    const pack = flyViktorPack(4);
    expect(viktorShiftNote(4)).toContain("31% (n=13) vs 10% in G1");
    expect(buildTendencyShifts(pack.topPicks).some((shift) => shift.championId === "viktor")).toBe(
      false,
    );
  });
});

describe("tendency pack", () => {
  it("surfaces sample sizes for FlyQuest", () => {
    const pack = computeTendencyPack("fly", "all");
    expect(pack.matchCount).toBeGreaterThan(0);
    expect(pack.topBans[0]?.sampleSize).toBe(pack.matchCount);
    expect(pack.topPicks.length).toBeGreaterThan(0);
    expect(pack.gameIndexShiftNotes.length).toBeGreaterThan(0);
  });

  it("only reports ban→answer when that champion was actually banned by us", () => {
    const pack = computeTendencyPack("fly", "all");
    for (const row of pack.answersAfterBan) {
      expect(row.sampleSize).toBeGreaterThanOrEqual(2);
      expect(row.answerChampionId).not.toBe(row.bannedChampionId);
      expect(row.count).toBeLessThanOrEqual(row.sampleSize);
    }
  });

  it("filters by patch", () => {
    const pack = computeTendencyPack("fly", "15.21");
    expect(pack.patchFilter).toBe("15.21");
    expect(pack.matchCount).toBeGreaterThan(0);
    expect(pack.matchCount).toBeLessThan(computeTendencyPack("fly", "all").matchCount);
  });
});
