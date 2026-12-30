import { describe, expect, it } from "vitest";
import { assessGameDraft } from "@/lib/draft/validate";
import { reserveResilienceRolePools } from "@/lib/data/demo-plan";
import { createReserveResiliencePlan } from "@/lib/data/demo-plan";
import { championAvailability } from "@/lib/fearless/availability";
import {
  addDenialBranch,
  championRestriction,
  isRecommendationEligible,
  lockGamePicks,
  toggleGameChampion,
  toggleObservedOpponentBan,
  updateGamePlan,
} from "@/lib/fearless/engine";
import { lockEligibility, lockGame, validateGamePlan } from "@/lib/fearless/locks";
import { evaluatePlanFeasibility, stressTestPlan } from "@/lib/strategy/stress";
import { referenceStressEvaluate } from "@/lib/strategy/stress-reference.test-helper";
import type { SeriesState } from "@/lib/types";

const pools = reserveResilienceRolePools();
const g5 = (state: SeriesState) => state.games[4];
const withObserved = (state: SeriesState, ...ids: string[]) =>
  ids.reduce((next, id) => toggleObservedOpponentBan(next, 5, id), state);
/** Force an illegal draft past the pickers, as stale or imported state would. */
const forced = () => {
  const base = withObserved(createReserveResiliencePlan(), "gnar");
  return updateGamePlan(base, 5, {
    plannedPicks: ["gnar", "sejuani", "sylas", "varus", "bard"],
    opponentPicks: ["gragas", "jarvaniv", "yone", "ziggs", "thresh"],
    priorityBans: [],
  });
};

describe("a champion the opponent banned in this game", () => {
  const state = withObserved(createReserveResiliencePlan(), "gnar");

  it.each(["plannedPicks", "opponentPicks", "priorityBans"] as const)("cannot be added to %s", (key) => {
    const cleared = updateGamePlan(state, 5, { [key]: [] });
    expect(championRestriction(cleared, 5, key, "gnar").kind).toBe("banned");
    expect(toggleGameChampion(cleared, 5, key, "gnar")).toBe(cleared);
  });

  it("is not available, recommendable or usable as a backup", () => {
    expect(championAvailability(state, "gnar", 5).status).toBe("banned-this-game");
    for (const action of ["ban", "expect-pick", "expect-ban"] as const) {
      expect(isRecommendationEligible(state, 5, action, "gnar")).toBe(false);
    }
    const planned = updateGamePlan(state, 5, { plannedPicks: ["sejuani"] });
    expect(addDenialBranch(planned, 5, "sejuani", "gnar")).toBe(planned);
  });

  it("blocks validation and locking", () => {
    const illegal = forced();
    expect(validateGamePlan(illegal, 5).map((i) => i.kind)).toContain("ban-and-pick");
    expect(lockEligibility(illegal, 5, { c9Pools: pools.c9, opponentPools: pools.opponent }).ok).toBe(false);
    expect(assessGameDraft(illegal, 5).lockable).toBe(false);
    expect(() => lockGame(illegal, 5)).toThrow(/Gnar/);
    expect(() => lockGamePicks(illegal, 5, g5(illegal).plannedPicks, g5(illegal).opponentPicks)).toThrow(/gnar/i);
    expect(evaluatePlanFeasibility(illegal, pools).feasible).toBe(false);
  });

  it("is never tested as a future disruption", () => {
    const before = stressTestPlan(createReserveResiliencePlan(), pools, 2);
    const after = stressTestPlan(state, pools, 2);
    const names = (r: typeof after) => r.breakingSets.flatMap((s) => s.disruptions.map((d) => d.championId));
    expect(names(before)).toContain("gnar");
    expect(names(after)).not.toContain("gnar");
  });

  it("limits hypothetical bans to the opponent's remaining ban slots", () => {
    const four = withObserved(createReserveResiliencePlan(), "teemo", "yorick", "singed", "urgot");
    const five = withObserved(four, "shaco");
    const banCounts = (s: SeriesState) =>
      stressTestPlan(s, pools, 2).breakingSets.map((b) => b.disruptions.filter((d) => d.kind === "ban").length);
    expect(Math.max(0, ...banCounts(four))).toBe(1);
    expect(Math.max(0, ...banCounts(five))).toBe(0);
  });

  it("cannot record a champion already spent in an earlier game", () => {
    const stale = updateGamePlan(createReserveResiliencePlan(), 5, { opponentBans: ["vi"] });
    expect(validateGamePlan(stale, 5).map((i) => i.kind)).toContain("spent-ban");
  });

  it.each([
    ["gnar"],
    ["gnar", "sylas"],
    ["teemo", "yorick", "singed", "urgot"],
    ["teemo", "yorick", "singed", "urgot", "varus"],
  ])("matches the independent reference solver with %s recorded", (...ids) => {
    for (const budget of [1, 2] as const) {
      const banned = withObserved(createReserveResiliencePlan(), ...ids);
      const actual = stressTestPlan(banned, pools, budget);
      const expected = referenceStressEvaluate(banned, pools, budget);
      expect(actual.breakingDisruptionCount).toBe(expected.broken);
      expect(actual.testedDisruptions).toBe(expected.tested);
    }
  });

  describe("banned by both teams", () => {
    const planned = updateGamePlan(createReserveResiliencePlan(), 5, {
      plannedPicks: ["gnar", "sejuani", "sylas", "varus", "bard"],
      opponentPicks: ["gragas", "jarvaniv", "yone", "ziggs", "thresh"],
    });

    it("cannot happen in either order: the observed ban replaces our planned one", () => {
      const plannedFirst = toggleObservedOpponentBan(toggleGameChampion(planned, 5, "priorityBans", "lux"), 5, "lux");
      const observedFirst = toggleGameChampion(toggleObservedOpponentBan(planned, 5, "lux"), 5, "priorityBans", "lux");
      for (const next of [plannedFirst, observedFirst]) {
        expect(g5(next).opponentBans).toEqual(["lux"]);
        expect(g5(next).priorityBans).toEqual([]);
        expect(lockEligibility(next, 5).ok).toBe(true);
      }
    });

    it("blocks validation and locking when stale state holds both", () => {
      const stale = updateGamePlan(planned, 5, { priorityBans: ["lux"], opponentBans: ["lux"] });
      expect(validateGamePlan(stale, 5).map((i) => i.kind)).toContain("duplicate");
      expect(lockEligibility(stale, 5).ok).toBe(false);
      expect(() => lockGame(stale, 5)).toThrow(/lux/i);
      expect(() => lockGamePicks(stale, 5, g5(stale).plannedPicks, g5(stale).opponentPicks, ["lux"])).toThrow(/lux/i);
    });

    it("also reconciles on a locked game, without touching its picks", () => {
      const locked = lockGame(toggleGameChampion(planned, 5, "priorityBans", "lux"), 5);
      const next = toggleObservedOpponentBan(locked, 5, "lux");
      expect(g5(next).priorityBans).toEqual([]);
      expect(g5(next).plannedPicks).toEqual(g5(locked).plannedPicks);
      expect(next.spentChampions).toEqual(locked.spentChampions);
    });
  });
});
