import { describe, expect, it } from "vitest";
import { HISTORICAL_DRAFTS } from "@/lib/data/drafts";
import type { HistoricalDraft } from "@/lib/types";
import { computeHowToWin } from "./howToWin";

function draft(overrides: Partial<HistoricalDraft> & Pick<HistoricalDraft, "matchId">): HistoricalDraft {
  return {
    opponentId: "fly",
    patch: "15.22",
    date: "2026-01-01",
    seriesGameIndex: 1,
    side: "blue",
    result: "win",
    ourBans: [],
    opponentBans: [],
    ourPicks: [],
    opponentPicks: [],
    spentEntering: [],
    ...overrides,
  };
}

describe("how-to-win insights", () => {
  it("returns evidence-backed insights for FlyQuest", () => {
    const drafts = HISTORICAL_DRAFTS.filter((d) => d.opponentId === "fly");
    const insights = computeHowToWin(drafts);
    expect(insights.length).toBeGreaterThan(0);
    for (const row of insights) {
      expect(row.sampleSize).toBeGreaterThan(0);
      expect(row.count).toBeLessThanOrEqual(row.sampleSize);
      expect(row.detail).toMatch(/n=|\/\d+/);
    }
  });

  // Regression test for a real bug found via code review: the G1 insight used to
  // title itself "G1 priority: deny X" purely because X was the opponent's most
  // frequent pick, even when C9's own win/loss record showed they did *better*
  // when the opponent had X. That is not evidence for denying X.
  it("does not recommend denying a champion when C9's record is better when they have it", () => {
    // Mirrors the real FlyQuest/Rumble shape: Rumble is the most common G1 pick,
    // but C9 wins more often with Rumble present (3/5) than without it (2/5).
    const drafts: HistoricalDraft[] = [
      draft({ matchId: "m1", opponentPicks: ["rumble"], result: "win" }),
      draft({ matchId: "m2", opponentPicks: ["rumble"], result: "win" }),
      draft({ matchId: "m3", opponentPicks: ["rumble"], result: "win" }),
      draft({ matchId: "m4", opponentPicks: ["rumble"], result: "loss" }),
      draft({ matchId: "m5", opponentPicks: ["rumble"], result: "loss" }),
      draft({ matchId: "m6", opponentPicks: ["zyra"], result: "win" }),
      draft({ matchId: "m7", opponentPicks: ["zyra"], result: "win" }),
      draft({ matchId: "m8", opponentPicks: ["zyra"], result: "loss" }),
      draft({ matchId: "m9", opponentPicks: ["zyra"], result: "loss" }),
      draft({ matchId: "m10", opponentPicks: ["zyra"], result: "loss" }),
    ];
    const insights = computeHowToWin(drafts);
    const g1 = insights.find((i) => i.id === "g1-priority");
    expect(g1).toBeDefined();
    expect(g1!.title).not.toMatch(/^G1 priority: deny/);
    expect(g1!.title).toMatch(/^G1 trend: they favor/);
    expect(g1!.detail).toMatch(/does not show denying it would help/);
  });

  it("does recommend denying a champion when C9's record is genuinely worse when they have it", () => {
    const drafts: HistoricalDraft[] = [
      draft({ matchId: "m1", opponentPicks: ["viktor"], result: "loss" }),
      draft({ matchId: "m2", opponentPicks: ["viktor"], result: "loss" }),
      draft({ matchId: "m3", opponentPicks: ["viktor"], result: "loss" }),
      draft({ matchId: "m4", opponentPicks: ["viktor"], result: "win" }),
      draft({ matchId: "m5", opponentPicks: ["viktor"], result: "loss" }),
      draft({ matchId: "m6", opponentPicks: ["zyra"], result: "win" }),
      draft({ matchId: "m7", opponentPicks: ["zyra"], result: "win" }),
      draft({ matchId: "m8", opponentPicks: ["zyra"], result: "win" }),
      draft({ matchId: "m9", opponentPicks: ["zyra"], result: "loss" }),
      draft({ matchId: "m10", opponentPicks: ["zyra"], result: "win" }),
    ];
    const insights = computeHowToWin(drafts);
    const g1 = insights.find((i) => i.id === "g1-priority");
    expect(g1).toBeDefined();
    expect(g1!.title).toMatch(/^G1 priority: deny Viktor/);
    expect(g1!.detail).toMatch(/record favors denying it/);
  });
});
