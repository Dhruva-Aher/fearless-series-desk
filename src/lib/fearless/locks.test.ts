import { describe, expect, it } from "vitest";
import { registerChampionName } from "@/lib/data/champions";
import { createFlyQuestDemoPlan } from "@/lib/data/demo-plan";
import type { SeriesState } from "@/lib/types";
import {
  addDenialBranch,
  createEmptySeries,
  championRestriction,
  hasPlanContent,
  isRecommendationEligible,
  removeDenialBranch,
  toggleGameChampion,
  updateGamePlan,
} from "./engine";
import {
  isGameLocked,
  lockEligibility,
  lockGame,
  spentForGame,
  validateGamePlan,
} from "./locks";

type GameIndex = SeriesState["activeGameIndex"];

/** Fifty distinct champions: five C9 and five opponent picks for each Bo5 game. */
const DRAFTS: Record<GameIndex, { ours: string[]; theirs: string[] }> = {
  1: { ours: ["ksante", "sejuani", "azir", "jinx", "rakan"], theirs: ["ornn", "maokai", "ahri", "varus", "rell"] },
  2: { ours: ["renekton", "vi", "orianna", "kai_sa", "alistar"], theirs: ["rumble", "skarner", "tristana", "xayah", "leona"] },
  3: { ours: ["gnar", "nocturne", "viktor", "ziggs", "braum"], theirs: ["jayce", "zyra", "sylas", "ezreal", "bard"] },
  4: { ours: ["aatrox", "xinzhao", "syndra", "aphelios", "nautilus"], theirs: ["camille", "lee_sin", "leblanc", "caitlyn", "thresh"] },
  5: { ours: ["gwen", "jarvan_iv", "taliyah", "lucian", "milio"], theirs: ["jax", "wukong", "corki", "ashe", "lulu"] },
};

function plan(state: SeriesState, gameIndex: GameIndex, priorityBans: string[] = []): SeriesState {
  return updateGamePlan(state, gameIndex, {
    plannedPicks: DRAFTS[gameIndex].ours,
    opponentPicks: DRAFTS[gameIndex].theirs,
    priorityBans,
  });
}

function plannedSeries(format: "Bo3" | "Bo5" = "Bo3") {
  let state = createEmptySeries({ format, opponentId: "fly", patch: "15.22" });
  state = plan(state, 1);
  return plan(state, 2);
}

function lockThrough(state: SeriesState, last: GameIndex): SeriesState {
  let next = state;
  for (let g = 1; g <= last; g++) next = lockGame(next, g as GameIndex);
  return next;
}

describe("locked games", () => {
  it("does not treat a locked game's own picks as spent when revisiting it", () => {
    const state = lockGame(plannedSeries(), 1);

    expect(isGameLocked(state, 1)).toBe(true);
    expect(spentForGame(state, 1)).toEqual([]);
    expect(spentForGame(state, 2)).toEqual([...DRAFTS[1].ours, ...DRAFTS[1].theirs]);
    expect(validateGamePlan(state, 1)).toEqual([]);
  });

  it("shows a locked game only what earlier games spent", () => {
    const state = lockGame(lockGame(plannedSeries(), 1), 2);

    expect(spentForGame(state, 1)).toEqual([]);
    expect(spentForGame(state, 2)).toEqual([...DRAFTS[1].ours, ...DRAFTS[1].theirs]);
    expect(spentForGame(state, 3)).toEqual([
      ...DRAFTS[1].ours,
      ...DRAFTS[1].theirs,
      ...DRAFTS[2].ours,
      ...DRAFTS[2].theirs,
    ]);
    expect(validateGamePlan(state, 1)).toEqual([]);
    expect(validateGamePlan(state, 2)).toEqual([]);
  });

  it("does not mark a game locked when the engine rejects it", () => {
    const state = lockGame(plannedSeries(), 1);
    const reused = updateGamePlan(state, 2, {
      plannedPicks: ["ksante", "vi", "orianna", "kai_sa", "alistar"],
    });

    expect(() => lockGame(reused, 2)).toThrow("already spent");
    expect(isGameLocked(reused, 2)).toBe(false);
  });

  // Regression test for a real bug found via manual testing: Game 3 could be
  // locked before Game 1 or 2, and the resulting spent champions leaked
  // backward into the still-open earlier games.
  it("refuses to lock a later game before earlier games are locked", () => {
    const state = plannedSeries();
    expect(() => lockGame(state, 2)).toThrow(/Lock Game 1 before locking Game 2/);
    expect(isGameLocked(state, 2)).toBe(false);
  });

  it("reports action-specific champion restrictions and rejects over-capacity additions", () => {
    const state = updateGamePlan(createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    }), 1, {
      plannedPicks: ["aatrox", "ksante", "sejuani", "azir", "jinx"],
      opponentPicks: ["ornn", "maokai", "ahri", "varus", "rell"],
      priorityBans: ["camille", "gwen", "jax", "lucian", "milio"],
    });

    expect(championRestriction(state, 1, "plannedPicks", "aatrox")).toEqual({ kind: "selected" });
    expect(championRestriction(state, 1, "plannedPicks", "camille")).toEqual({ kind: "banned" });
    expect(championRestriction(state, 1, "plannedPicks", "ornn")).toEqual({ kind: "picked-by-opponent" });
    expect(championRestriction(state, 1, "priorityBans", "aatrox")).toEqual({ kind: "picked-by-c9" });
    expect(championRestriction(state, 1, "plannedPicks", "pantheon")).toEqual({
      kind: "list-full",
      current: 5,
      max: 5,
    });
    expect(championRestriction(state, 1, "priorityBans", "pantheon")).toEqual({
      kind: "list-full",
      current: 5,
      max: 5,
    });

    expect(toggleGameChampion(state, 1, "plannedPicks", "pantheon")).toBe(state);
    expect(toggleGameChampion(state, 1, "opponentPicks", "pantheon")).toBe(state);
    expect(toggleGameChampion(state, 1, "priorityBans", "pantheon")).toBe(state);
  });

  it("allows removal of a current selection and reports recommendation eligibility from current state", () => {
    const empty = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
    const selected = updateGamePlan(empty, 1, {
      plannedPicks: ["aatrox"],
      opponentPicks: ["rumble"],
      priorityBans: ["azir"],
    });

    expect(isRecommendationEligible(selected, 1, "expect-pick", "aatrox")).toBe(false);
    expect(isRecommendationEligible(selected, 1, "ban", "rumble")).toBe(false);
    expect(isRecommendationEligible(selected, 1, "expect-pick", "azir")).toBe(false);

    const removed = updateGamePlan(selected, 1, { plannedPicks: [] });
    expect(isRecommendationEligible(removed, 1, "expect-pick", "aatrox")).toBe(true);
    expect(championRestriction(removed, 1, "plannedPicks", "aatrox")).toEqual({ kind: "available" });
  });

  it("keeps opponent ban predictions eligible when our ban list is full, but not our ban call", () => {
    const state = updateGamePlan(createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    }), 1, {
      priorityBans: ["aatrox", "ksante", "sejuani", "azir", "jinx"],
    });

    expect(isRecommendationEligible(state, 1, "expect-ban", "pantheon")).toBe(true);
    expect(isRecommendationEligible(state, 1, "ban", "pantheon")).toBe(false);
  });

  it.each([
    [2, "Lock Game 1 before locking Game 2."],
    [3, "Lock Game 1 before locking Game 3."],
    [5, "Lock Game 1 before locking Game 5."],
  ] as const)("reports the first lock prerequisite for Game %i", (gameIndex, message) => {
    let state = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" });
    for (let game = 1; game <= 5; game++) state = plan(state, game as GameIndex);

    expect(lockEligibility(state, gameIndex)).toMatchObject({
      ok: false,
      reason: "order",
      message,
    });
    expect(() => lockGame(state, gameIndex)).toThrow(message);
  });

  it("reports the next missing predecessor and updates immediately after locking it", () => {
    let state = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" });
    for (let game = 1; game <= 5; game++) state = plan(state, game as GameIndex);
    state = lockGame(state, 1);

    expect(lockEligibility(state, 5)).toMatchObject({
      ok: false,
      reason: "order",
      message: "Lock Game 2 before locking Game 5.",
    });

    state = lockGame(state, 2);
    state = lockGame(state, 3);
    state = lockGame(state, 4);
    expect(lockEligibility(state, 5).ok).toBe(true);
    const finished = lockGame(state, 5);
    expect(finished.activeGameIndex).toBe(5);
    expect(finished.lockedGames).toEqual([1, 2, 3, 4, 5]);
  });

  it("reports a complete future plan's validation issue without conflating it with lock order", () => {
    const state = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
    const eligibility = lockEligibility(state, 1);

    expect(eligibility).toMatchObject({
      ok: false,
      reason: "issues",
      message: expect.stringContaining("needs 5 C9 and 5 opponent picks"),
    });
  });

  it("refuses to finalize an incomplete draft such as a single C9 pick", () => {
    let state = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
    state = updateGamePlan(state, 1, { plannedPicks: ["ksante"] });

    expect(() => lockGame(state, 1)).toThrow(/needs 5 C9 and 5 opponent picks/);
    expect(validateGamePlan(state, 1).map((issue) => issue.kind)).toEqual(["incomplete"]);
  });

  it("refuses to lock the same game twice and leaves state untouched", () => {
    const state = lockGame(plannedSeries(), 1);
    expect(() => lockGame(state, 1)).toThrow(/already locked/);
    expect(state.lockedGames).toEqual([1]);
    expect(state.spentChampions).toHaveLength(10);
  });

  it("treats every editable field of a locked game as immutable", () => {
    const state = lockThrough(plan(plannedSeries(), 1, ["aatrox"]), 1);

    expect(updateGamePlan(state, 1, { priorityBans: ["aatrox", "lucian"] })).toBe(state);
    expect(updateGamePlan(state, 1, { winCondition: "changed" })).toBe(state);
    expect(updateGamePlan(state, 1, { notes: "changed" })).toBe(state);
    expect(updateGamePlan(state, 1, { branchIfDenied: [] })).toBe(state);
    expect(toggleGameChampion(state, 1, "priorityBans", "lucian")).toBe(state);
    expect(toggleGameChampion(state, 1, "priorityBans", "aatrox")).toBe(state);
    expect(toggleGameChampion(state, 1, "plannedPicks", "ksante")).toBe(state);
    expect(toggleGameChampion(state, 1, "opponentPicks", "ornn")).toBe(state);
    expect(addDenialBranch(state, 1, "sejuani", "lucian")).toBe(state);
    expect(removeDenialBranch(state, 1, "sejuani", "nocturne")).toBe(state);

    // The next, unlocked game stays editable.
    const edited = toggleGameChampion(state, 2, "priorityBans", "lucian");
    expect(edited).not.toBe(state);
    expect(edited.games[1].priorityBans).toContain("lucian");
  });
});

describe("Fearless spent champions and bans", () => {
  it("rejects banning a C9 or opponent Game 1 pick in Game 2", () => {
    const state = lockGame(plannedSeries(), 1);

    expect(toggleGameChampion(state, 2, "priorityBans", "ksante")).toBe(state);
    expect(toggleGameChampion(state, 2, "priorityBans", "ornn")).toBe(state);

    const forced = updateGamePlan(state, 2, { priorityBans: ["ksante", "ornn"] });
    expect(
      validateGamePlan(forced, 2)
        .filter((issue) => issue.kind === "spent-ban")
        .map((issue) => issue.championId),
    ).toEqual(["ksante", "ornn"]);
    expect(() => lockGame(forced, 2)).toThrow(/cannot be banned in Game 2/);
  });

  it.each([2, 3, 4, 5] as const)("rejects banning a Game 1 pick in Game %i of a Bo5", (gameIndex) => {
    let state = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" });
    for (let g = 1; g <= 5; g++) state = plan(state, g as GameIndex);
    state = lockThrough(state, (gameIndex - 1) as GameIndex);

    expect(toggleGameChampion(state, gameIndex, "priorityBans", "sejuani")).toBe(state);
    const forced = updateGamePlan(state, gameIndex, { priorityBans: ["sejuani"] });
    expect(validateGamePlan(forced, gameIndex).some((issue) => issue.kind === "spent-ban")).toBe(true);
    expect(() => lockGame(forced, gameIndex)).toThrow(/sejuani|Sejuani/);
  });

  it("keeps a Game 1 ban that was never picked available in Game 2", () => {
    const state = lockGame(plan(plannedSeries(), 1, ["aatrox", "xinzhao"]), 1);

    expect(state.spentChampions).not.toContain("aatrox");
    const banned = toggleGameChampion(state, 2, "priorityBans", "aatrox");
    expect(banned.games[1].priorityBans).toEqual(["aatrox"]);
    const picked = toggleGameChampion(state, 2, "opponentPicks", "xinzhao");
    expect(picked).toBe(state); // opponent picks are already full in this fixture
    const freed = toggleGameChampion(state, 2, "opponentPicks", "leona");
    expect(toggleGameChampion(freed, 2, "opponentPicks", "xinzhao").games[1].opponentPicks).toContain(
      "xinzhao",
    );
  });

  it("applies identical restrictions to a dynamically registered GRID champion", () => {
    registerChampionName("pantheon", "Pantheon");
    let state = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
    state = updateGamePlan(state, 1, {
      plannedPicks: ["pantheon", "sejuani", "azir", "jinx", "rakan"],
      opponentPicks: DRAFTS[1].theirs,
    });
    state = lockGame(state, 1);

    expect(toggleGameChampion(state, 2, "priorityBans", "pantheon")).toBe(state);
    expect(toggleGameChampion(state, 2, "plannedPicks", "pantheon")).toBe(state);
    expect(toggleGameChampion(state, 2, "opponentPicks", "pantheon")).toBe(state);
    expect(addDenialBranch(plan(state, 2), 2, "vi", "pantheon").games[1].branchIfDenied).toEqual([]);
    const forced = updateGamePlan(state, 2, { priorityBans: ["pantheon"] });
    expect(validateGamePlan(forced, 2)[0]?.message).toContain("Pantheon is already spent");
  });

  it("revalidates future plans made before an earlier game was locked, preserving the work", () => {
    let state = plannedSeries();
    state = updateGamePlan(state, 2, {
      plannedPicks: ["ksante", "vi", "orianna", "kai_sa", "alistar"],
      priorityBans: ["ornn"],
    });
    expect(validateGamePlan(state, 2).filter((issue) => issue.kind !== "incomplete")).toEqual([]);

    state = lockGame(state, 1);
    const kinds = validateGamePlan(state, 2).map((issue) => `${issue.kind}:${issue.championId}`);
    expect(kinds).toEqual(expect.arrayContaining(["spent-pick:ksante", "spent-ban:ornn"]));
    expect(() => lockGame(state, 2)).toThrow();
    expect(state.games[1].plannedPicks).toContain("ksante");

    state = toggleGameChampion(state, 2, "plannedPicks", "ksante");
    state = toggleGameChampion(state, 2, "priorityBans", "ornn");
    state = toggleGameChampion(state, 2, "plannedPicks", "renekton");
    expect(validateGamePlan(state, 2)).toEqual([]);
    expect(isGameLocked(lockGame(state, 2), 2)).toBe(true);
  });

  it("rejects a champion on both teams or both banned and picked in one game", () => {
    let state = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
    state = toggleGameChampion(state, 1, "plannedPicks", "azir");
    expect(toggleGameChampion(state, 1, "opponentPicks", "azir")).toBe(state);
    expect(toggleGameChampion(state, 1, "priorityBans", "azir")).toBe(state);

    const forced = updateGamePlan(state, 1, { opponentPicks: ["azir"], priorityBans: ["azir"] });
    const kinds = validateGamePlan(forced, 1).map((issue) => issue.kind);
    expect(kinds).toEqual(expect.arrayContaining(["both-sides", "ban-and-pick"]));
  });
});

describe("backup branches", () => {
  it("only accepts live, unused backups for a planned pick, once per pick", () => {
    let state = lockGame(plannedSeries(), 1);

    expect(addDenialBranch(state, 2, "vi", "sejuani")).toBe(state); // spent in G1
    expect(addDenialBranch(state, 2, "vi", "rumble")).toBe(state); // opponent pick this game
    expect(addDenialBranch(state, 2, "lucian", "xinzhao")).toBe(state); // not a planned pick
    state = updateGamePlan(state, 2, { priorityBans: ["aatrox"] });
    expect(addDenialBranch(state, 2, "vi", "aatrox")).toBe(state); // banned this game

    state = addDenialBranch(state, 2, "vi", "xinzhao");
    expect(state.games[1].branchIfDenied).toEqual([{ denied: "vi", replaceWith: "xinzhao" }]);
    expect(addDenialBranch(state, 2, "vi", "lucian")).toBe(state); // duplicate denied pick
  });

  it("rejects one backup champion being assigned to multiple denial branches", () => {
    const state = addDenialBranch(lockGame(plannedSeries(), 1), 2, "vi", "gwen");
    expect(addDenialBranch(state, 2, "orianna", "gwen")).toBe(state);

    const invalid = updateGamePlan(state, 2, {
      branchIfDenied: [
        { denied: "vi", replaceWith: "gwen" },
        { denied: "orianna", replaceWith: "gwen" },
      ],
    });
    expect(validateGamePlan(invalid, 2).some((issue) => issue.kind === "invalid-branch")).toBe(true);
    expect(() => lockGame(invalid, 2)).toThrow(/backup.*Gwen.*already used/i);
  });

  it("flags a branch whose primary pick was removed or whose backup was spent later", () => {
    let state = plannedSeries();
    state = addDenialBranch(state, 2, "vi", "jayce");
    state = toggleGameChampion(state, 2, "plannedPicks", "vi");
    expect(validateGamePlan(state, 2).some((issue) => issue.kind === "invalid-branch")).toBe(true);

    state = toggleGameChampion(state, 2, "plannedPicks", "vi");
    state = addDenialBranch(state, 2, "orianna", "ahri"); // Ahri is planned for G1, not yet spent
    state = lockGame(state, 1);
    expect(
      validateGamePlan(state, 2).find((issue) => issue.kind === "invalid-branch")?.message,
    ).toContain("Ahri is already spent");

    state = removeDenialBranch(state, 2, "orianna", "ahri");
    expect(validateGamePlan(state, 2).some((issue) => issue.kind === "invalid-branch")).toBe(false);
    expect(isGameLocked(lockGame(state, 2), 2)).toBe(true);
  });
});

describe("complete series", () => {
  it("locks a full Bo5 with fifty distinct spent champions and no spent bans", () => {
    let state = createEmptySeries({ format: "Bo5", opponentId: "fly", patch: "15.22" });
    for (let g = 1; g <= 5; g++) {
      state = plan(state, g as GameIndex, g === 1 ? ["kalista"] : []);
      state = lockGame(state, g as GameIndex);
    }

    expect(state.lockedGames).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(state.spentChampions).size).toBe(50);
    expect(state.spentChampions).not.toContain("kalista");
    for (let g = 1; g <= 5; g++) {
      expect(validateGamePlan(state, g as GameIndex)).toEqual([]);
      expect(updateGamePlan(state, g as GameIndex, { winCondition: "x" })).toBe(state);
    }
    expect(state.activeGameIndex).toBe(5);
  });

  it("locks every game of the FlyQuest sample plan without contradictions", () => {
    let state = createFlyQuestDemoPlan();
    for (let g = 1; g <= 3; g++) {
      expect(validateGamePlan(state, g as GameIndex)).toEqual([]);
      state = lockGame(state, g as GameIndex);
    }
    expect(state.spentChampions).toHaveLength(30);
  });

  it("reports whether a series has coach work that a reset would discard", () => {
    const empty = createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
    expect(hasPlanContent(empty)).toBe(false);
    expect(hasPlanContent(updateGamePlan(empty, 2, { winCondition: "stack fights" }))).toBe(true);
    expect(hasPlanContent(createFlyQuestDemoPlan())).toBe(true);
  });
});
