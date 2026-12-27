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

  it("describes a G1 pick and win-rate comparison as observational, not a ban recommendation", () => {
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
    expect(g1!.detail).toMatch(/observational association/);
    expect(g1!.detail).toMatch(/does not establish that banning it improves outcomes/);
  });

  it("does not show a 0/0 outcome comparison when every game includes the champion", () => {
    const insights = computeHowToWin([
      draft({ matchId: "m1", opponentPicks: ["aatrox"] }),
      draft({ matchId: "m2", opponentPicks: ["aatrox"] }),
    ]);
    const g1 = insights.find((insight) => insight.id === "g1-priority");
    expect(g1?.detail).toMatch(/no games without it in this sample for comparison/);
    expect(g1?.detail).not.toMatch(/0\/0/);
  });

  it("does not turn a worse observational record into a causal ban recommendation", () => {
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
    expect(g1!.title).toMatch(/^G1 trend: they favor Viktor/);
    expect(g1!.detail).toMatch(/observational association/);
    expect(g1!.detail).toMatch(/does not establish that banning it improves outcomes/);
  });

  it("describes ban answers as same-game conditional co-occurrences", () => {
    const drafts = [
      draft({ matchId: "m1", opponentPicks: ["aatrox"] }),
      draft({ matchId: "m2", opponentPicks: ["aatrox"] }),
      draft({ matchId: "m3", opponentPicks: ["aatrox"] }),
      draft({ matchId: "m4", ourBans: ["aatrox"], opponentPicks: ["azir"] }),
      draft({ matchId: "m5", ourBans: ["aatrox"], opponentPicks: ["azir"] }),
    ];
    const answer = computeHowToWin(drafts).find((insight) => insight.id === "ban-answer");
    expect(answer?.title).toMatch(/^In C9-ban drafts/);
    expect(answer?.detail).toMatch(/same game/);
    expect(answer?.detail).toMatch(/not an ordered or guaranteed response/);
    expect(answer?.detail).not.toMatch(/If we ban/);
  });
});
