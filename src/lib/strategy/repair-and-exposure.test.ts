import { describe, expect, it } from "vitest";
import { opponentBanWatchlist } from "@/lib/analytics/ban-watchlist";
import { createReserveResiliencePlan, reserveResilienceRolePools } from "@/lib/data/demo-plan";
import { toggleGameChampion, toggleObservedOpponentBan, updateGamePlan } from "@/lib/fearless/engine";
import { appliedRepair, setRepair, type RepairEdit } from "./apply-repair";
import { computeExposure } from "./exposure";
import { compareRepairs, openTargetGame, rankRepairs, type RankedRepair } from "./rank-repairs";

const pools = reserveResilienceRolePools();
const base = () => createReserveResiliencePlan(undefined, "tl");
const BARD: RepairEdit = { gameIndex: 1, outgoingChampionId: "karma", incomingChampionId: "bard" };
const MILIO: RepairEdit = { gameIndex: 1, outgoingChampionId: "karma", incomingChampionId: "milio" };
const row = (championId: string, count: number) => ({ championId, count, sampleSize: 24 });

describe("Team Liquid exercise spent state", () => {
  it("spends exactly the 40 champions of Games 1–4 and blocks them in Game 5", () => {
    const state = base();
    expect(new Set(state.spentChampions).size).toBe(40);
    expect(state.spentChampions).toHaveLength(40);
    for (const id of state.spentChampions) {
      for (const list of ["plannedPicks", "opponentPicks", "priorityBans"] as const) {
        expect(toggleGameChampion(state, 5, list, id)).toBe(state);
      }
      expect(toggleObservedOpponentBan(state, 5, id)).toBe(state);
    }
  });

  it("re-derives spent champions on every repair and restore without touching the baseline", () => {
    const baseline = base();
    const snapshot = JSON.stringify(baseline);
    const bard = setRepair(baseline, baseline, BARD, pools).state;
    expect(bard.spentChampions).toContain("bard");
    expect(bard.spentChampions).not.toContain("karma");
    const milio = setRepair(bard, baseline, MILIO, pools).state;
    expect(milio.spentChampions).toContain("milio");
    expect(milio.spentChampions).not.toContain("bard");
    expect(appliedRepair(milio, baseline)).toEqual(MILIO);
    const restored = setRepair(milio, baseline, null).state;
    expect(restored.spentChampions).toContain("karma");
    expect(restored.spentChampions).toHaveLength(40);
    expect(JSON.stringify(baseline)).toBe(snapshot);
  });
});

describe("applying a repair to an edited draft", () => {
  it("changes only the earlier-game picks", () => {
    const baseline = base();
    let current = updateGamePlan(baseline, 5, {
      priorityBans: ["gnar"],
      plannedPicks: ["sejuani"],
      opponentPicks: ["sion"],
      opponentBans: ["jinx_placeholder"],
      notes: "keep me",
      winCondition: "and me",
    });
    current = { ...current, activeGameIndex: 3 };
    const { state, problems } = setRepair(current, baseline, BARD, pools);
    expect(problems).toEqual([]);
    expect(state.games[4]).toEqual(current.games[4]);
    expect(state.activeGameIndex).toBe(3);
    expect(state.games[0].plannedPicks).toEqual(["ksante", "vi", "azir", "jinx", "bard"]);
  });

  it("rejects a repair that would reuse a champion the coach already placed later", () => {
    const baseline = base();
    for (const patch of [{ plannedPicks: ["bard"] }, { priorityBans: ["bard"] }, { opponentBans: ["bard"] }]) {
      const current = updateGamePlan(baseline, 5, patch);
      expect(setRepair(current, baseline, BARD, pools).problems.join(" ")).toMatch(/Bard/);
    }
  });

  it("rejects restoring Karma after Karma was drafted later", () => {
    const baseline = base();
    const repaired = setRepair(baseline, baseline, BARD, pools).state;
    const current = updateGamePlan(repaired, 5, { plannedPicks: ["karma"] });
    expect(setRepair(current, baseline, null).problems.join(" ")).toMatch(/Karma/);
  });
});

describe("ban watchlist", () => {
  it("abstains without evidence and never pads with unsupported champions", () => {
    expect(opponentBanWatchlist(base(), 5).status).toBe("insufficient-evidence");
    expect(opponentBanWatchlist(base(), 5, { topBans: [row("yone", 10)] }).entries.map((e) => e.championId))
      .toEqual(["yone"]);
  });

  it("never reads our priority bans as the opponent's history", () => {
    const state = updateGamePlan({ ...base(), lockedGames: [] }, 1, { priorityBans: ["bard"] });
    expect(opponentBanWatchlist(state, 2).status).toBe("insufficient-evidence");
  });

  it("ranks observed series bans first and excludes unavailable champions", () => {
    let state = toggleObservedOpponentBan(base(), 4, "maokai");
    state = updateGamePlan(state, 5, { priorityBans: ["yone"], opponentPicks: ["sylas"], opponentBans: ["gwen"] });
    const list = opponentBanWatchlist(state, 5, {
      topBans: ["yone", "gwen", "sylas", "gnar", "cassiopeia"].map((id, i) => row(id, 12 - i)),
    });
    expect(list.entries.map((e) => e.championId)).toEqual(["maokai", "gnar"]);
    expect(list.entries[0]).toMatchObject({ seriesBans: 1, historyLabel: null, weight: 0.29 });
  });
});

describe("exposure score", () => {
  const tendencies = { topBans: [row("gnar", 5), row("bard", 6), row("yone", 10)] };

  it("is unknown, never zero, without evidence", () => {
    expect(computeExposure(base(), pools, 5, opponentBanWatchlist(base(), 5)).score).toBeNull();
    expect(rankRepairs(base(), pools, 1).map((r) => r.predictedExposure)).toEqual([null, null]);
  });

  it("gives full impact only to a ban that breaks the plan alone", () => {
    const { items } = computeExposure(base(), pools, 5, opponentBanWatchlist(base(), 5, tendencies));
    const by = Object.fromEntries(items.map((i) => [i.championId, i]));
    expect(by.gnar).toMatchObject({ kind: "fatal", impact: 1 });
    expect(by.bard.kind).toBe("conditional");
    expect(by.bard.impact).toBeLessThan(1);
    expect(by.yone).toMatchObject({ kind: "off-pool", impact: 0 });
  });

  it("scores each repair against its own repaired draft", () => {
    const only = { topBans: [row("bard", 6)] };
    const ranked = rankRepairs(base(), pools, 1, only);
    const by = Object.fromEntries(ranked.map((r) => [r.edit.incomingChampionId, r.predictedExposure]));
    // Once Bard is spent in Game 1 there is no evidence left to score it with.
    expect(by.bard).toBeNull();
    expect(by.milio).not.toBeNull();
  });

  it("targets the first unlocked game whichever tab is open", () => {
    const expected = rankRepairs(base(), pools, 1, tendencies);
    for (const activeGameIndex of [1, 3, 5] as const) {
      const state = { ...base(), activeGameIndex };
      expect(openTargetGame(state)).toBe(5);
      expect(rankRepairs(state, pools, 1, tendencies).map((r) => [r.id, r.predictedExposure]))
        .toEqual(expected.map((r) => [r.id, r.predictedExposure]));
    }
  });

  it("orders known and unknown exposure transitively", () => {
    const make = (id: string, predictedExposure: number | null, remainingFlexibility: number): RankedRepair => ({
      id, edit: BARD, beforeBroken: 1, breakingScenarios: 0, changedSelections: 1,
      worstCaseUncoveredRoles: 0, remainingFlexibility, predictedExposure,
    });
    const [a, b, c] = [make("a", 0.1, 1), make("b", null, 2), make("c", 0.2, 3)];
    for (const input of [[a, b, c], [c, b, a], [b, a, c]]) {
      expect([...input].sort(compareRepairs).map((r) => r.id)).toEqual(["a", "c", "b"]);
    }
  });
});
