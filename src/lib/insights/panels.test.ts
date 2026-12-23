import { describe, expect, it } from "vitest";
import type { HistoricalDraft } from "@/lib/types";
import { confidenceFor } from "./confidence";
import { buildSelfScout } from "./selfScout";
import { buildWinImpact } from "./winImpact";

function draft(n: number, over: Partial<HistoricalDraft> = {}): HistoricalDraft {
  return {
    matchId: `m${n}`,
    opponentId: "fly",
    patch: "15.1",
    date: "2025-01-01",
    seriesGameIndex: 1,
    side: "blue",
    result: "win",
    ourBans: ["yone"],
    opponentBans: ["aurora"],
    ourPicks: ["vi"],
    opponentPicks: ["ahri"],
    spentEntering: [],
    ...over,
  };
}

const many = (length: number, over: Partial<HistoricalDraft> = {}) =>
  Array.from({ length }, (_, i) => draft(i, over));

describe("confidence rule", () => {
  it("hides thin stats and marks small samples", () => {
    expect(confidenceFor(2, 2)).toBe("hidden");
    expect(confidenceFor(1, 30)).toBe("hidden");
    expect(confidenceFor(2, 4)).toBe("low");
    expect(confidenceFor(2, 30)).toBe("low");
    expect(confidenceFor(3, 5)).toBe("solid");
  });
});

describe("win impact", () => {
  it("shows nothing from two drafts and reports what it hid", () => {
    const result = buildWinImpact(many(2));
    expect(result.rows).toEqual([]);
    expect(result.hidden).toBeGreaterThan(0);
  });

  it("flags a sentence that quotes a win record from under five games", () => {
    // Ahri is in 5 of 6 Game 1 drafts, so the "without" record rests on one game.
    const drafts = [...many(5), draft(9, { opponentPicks: ["azir"] })];
    const row = buildWinImpact(drafts).rows.find((r) => r.id === "g1-priority");
    expect(row?.detail).toContain("1/1");
    expect(row?.lowConfidence).toBe(true);
  });

  it("does not call anything Game 1 when the sample has no Game 1", () => {
    const rows = buildWinImpact(many(6, { seriesGameIndex: 2 })).rows;
    expect(rows.some((r) => r.id === "g1-priority")).toBe(false);
  });
});

describe("self-scout", () => {
  it("reads Cloud9's own bans and picks, not the opponent's", () => {
    const scout = buildSelfScout("fly", "all", many(6));
    expect(scout.picks.map((r) => r.championId)).toEqual(["vi"]);
    expect(scout.bans.map((r) => r.championId)).toEqual(["yone"]);
    expect(scout.picks[0]).toMatchObject({ count: 6, sampleSize: 6 });
  });

  it("shows no patterns under three drafts", () => {
    const scout = buildSelfScout("fly", "all", many(2));
    expect(scout.picks).toEqual([]);
    expect(scout.shifts).toBeNull();
  });

  it("compares Game 1 with Game 3+ using both sample sizes", () => {
    const drafts = [...many(3), ...many(3, { seriesGameIndex: 3, ourPicks: ["jinx"] })];
    expect(buildSelfScout("fly", "all", drafts).shifts).toEqual([
      {
        championId: "jinx",
        game1: { count: 0, sampleSize: 3 },
        later: { count: 3, sampleSize: 3 },
        lowConfidence: true,
      },
    ]);
  });
});
