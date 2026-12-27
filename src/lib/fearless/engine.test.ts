import { describe, expect, it } from "vitest";
import {
  createEmptySeries,
  isChampionAvailable,
  lockGamePicks,
  poolStressForPlan,
  resolveBranches,
  spendChampions,
} from "./engine";

describe("Fearless state machine", () => {
  it("creates Bo5 with five empty game slots", () => {
    const s = createEmptySeries({
      format: "Bo5",
      opponentId: "fly",
      patch: "15.22",
    });
    expect(s.games).toHaveLength(5);
    expect(s.spentChampions).toEqual([]);
    expect(s.activeGameIndex).toBe(1);
  });

  it("spends picks but not duplicate entries", () => {
    expect(spendChampions(["aatrox"], ["sejuani", "aatrox", ""])).toEqual([
      "aatrox",
      "sejuani",
    ]);
  });

  it("locks G1 picks and advances to G2", () => {
    let s = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    });
    s = lockGamePicks(s, 1, [
      "renekton",
      "sejuani",
      "azir",
      "jinx",
      "rakan",
      "aatrox",
      "vi",
      "ahri",
      "kai_sa",
      "alistar",
    ]);
    expect(s.spentChampions).toHaveLength(10);
    expect(s.activeGameIndex).toBe(2);
    expect(isChampionAvailable("sejuani", s.spentChampions)).toBe(false);
    expect(isChampionAvailable("ornn", s.spentChampions)).toBe(true);
  });

  it("rejects re-picking a spent champion", () => {
    let s = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    });
    s = lockGamePicks(s, 1, ["sejuani"]);
    expect(() => lockGamePicks(s, 2, ["sejuani"])).toThrow(/Fearless violation/);
  });

  it("spends opponent picks as well as ours", () => {
    let s = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    });
    s = lockGamePicks(s, 1, ["ksante", "sejuani"], ["aatrox", "xinzhao"]);
    expect(s.spentChampions).toEqual(
      expect.arrayContaining(["ksante", "sejuani", "aatrox", "xinzhao"]),
    );
    expect(s.spentChampions).toHaveLength(4);
    expect(s.games[0]?.opponentPicks).toEqual(["aatrox", "xinzhao"]);
    expect(() => lockGamePicks(s, 2, ["aatrox"])).toThrow(/Fearless violation/);
  });

  it("rejects both sides picking the same champion", () => {
    const s = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    });
    expect(() => lockGamePicks(s, 1, ["azir"], ["azir"])).toThrow(
      /Draft collision/,
    );
  });

  // Regression test for a real bug found via manual testing: a champion could be
  // locked in as both a priority ban and a pick (ours or theirs) in the same game,
  // with no validation anywhere in the lock path.
  it("rejects a champion that is both a priority ban and a pick", () => {
    const s = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    });
    expect(() =>
      lockGamePicks(s, 1, ["aatrox", "sejuani"], ["ornn"], ["aatrox"]),
    ).toThrow(/Draft collision/);
    expect(() =>
      lockGamePicks(s, 1, ["ksante", "sejuani"], ["aatrox"], ["aatrox"]),
    ).toThrow(/Draft collision/);
  });

  it("rejects a direct lock whose priority bans include a spent champion", () => {
    let s = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
    s = lockGamePicks(s, 1, ["pantheon"], ["ornn"], ["aatrox"]);
    expect(() => lockGamePicks(s, 2, ["sejuani"], ["vi"], ["pantheon"])).toThrow(
      /pantheon is already spent and cannot be banned in G2/,
    );
    expect(() => lockGamePicks(s, 2, ["sejuani"], ["vi"], ["ornn"])).toThrow(/cannot be banned/);
    // A Game 1 ban that nobody picked is still a legal Game 2 ban or pick.
    expect(lockGamePicks(s, 2, ["aatrox"], ["vi"], ["xinzhao"]).spentChampions).toContain("aatrox");
  });

  it("rejects a direct lock of an already locked game", () => {
    const s = {
      ...createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" }),
      lockedGames: [1 as const],
    };
    expect(() => lockGamePicks(s, 1, [], [])).toThrow(/already locked/);
  });

  it("flags pool stress for spent planned picks", () => {
    expect(poolStressForPlan(["azir", "ornn"], ["azir"])).toEqual(["azir"]);
  });

  it("resolves branch replacements when denied", () => {
    const plan = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    }).games[0];
    plan.plannedPicks = ["sejuani", "azir"];
    plan.branchIfDenied = [{ denied: "sejuani", replaceWith: "maokai" }];
    const resolved = resolveBranches(plan, ["sejuani"]);
    expect(resolved.picks).toEqual(["maokai", "azir"]);
    expect(resolved.applied).toHaveLength(1);
  });
});
