import { describe, expect, it } from "vitest";
import { createBo5TradeoffPlan, bo5TradeoffRolePools } from "@/lib/data/demo-plan";
import { createEmptySeries } from "@/lib/fearless/engine";
import { lockGame } from "@/lib/fearless/locks";
import type { RolePools } from "@/lib/scenario/feasibility";
import {
  applyDisruptionForPreview,
  applyDisruptionsForPreview,
  classifyDisruption,
  compareMatchedDisruptions,
  disruptionSetKey,
  evaluatePlanFeasibility,
  previewRepair,
  stressTestPlan,
} from "./stress";
import {
  referenceCanonicalKey,
  referenceClassify,
  referencePlanFeasible,
  referenceStressEvaluate,
} from "./stress-reference.test-helper";

function lockedExercise() {
  const pools = bo5TradeoffRolePools();
  let state = createBo5TradeoffPlan();
  for (const gameIndex of [1, 2, 3, 4] as const) {
    state = lockGame(state, gameIndex, { c9Pools: pools.c9, opponentPools: pools.opponent });
  }
  return { state, pools };
}

describe("series stress test", () => {
  it("finds a legal opponent disruption that breaks a prepared Game 5 plan", () => {
    const { state, pools } = lockedExercise();
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    expect(evaluatePlanFeasibility(prepared, pools).feasible).toBe(true);
    const banned = applyDisruptionForPreview(prepared, { kind: "ban", championId: "lulu", gameIndex: 5 });
    expect(banned).not.toBeNull();
    expect(evaluatePlanFeasibility(banned!, pools).feasible).toBe(false);

    const result = stressTestPlan(prepared, pools, 1);
    expect(result.status).toBe("breaks-after-tested-actions");
    expect(result.minimumBreakingBudget).toBe(1);
    expect(result.breakingDisruptions.length).toBe(1);
    expect(result.breakingDisruptionCount).toBeGreaterThan(0);
    expect(result.witness?.explanation.length).toBeGreaterThan(0);
    expect(result.searchCoverage).toMatch(/not a win probability|scenario count/);
    expect(result.explanation).not.toMatch(/win probability/i);
    expect(result.testedDisruptions).toBeGreaterThan(result.survivedDisruptions);
    const repair = result.repairs.find((item) => item.survivesSameDisruption);
    expect(repair).toBeTruthy();
    const preview = previewRepair(prepared, repair!);
    expect(preview.games.find((game) => game.gameIndex === 1)?.plannedPicks).toEqual(
      prepared.games.find((game) => game.gameIndex === 1)?.plannedPicks,
    );
    const disrupted = applyDisruptionForPreview(preview, result.breakingDisruptions[0]);
    expect(disrupted).not.toBeNull();
    expect(evaluatePlanFeasibility(disrupted!, pools).feasible).toBe(true);
  });

  it("projects a later game when the open game lists are full and finds a repairable disruption", () => {
    const pools = bo5TradeoffRolePools();
    const state = {
      ...createBo5TradeoffPlan(),
      games: createBo5TradeoffPlan().games.map((game) =>
        game.gameIndex === 1 ? { ...game, plannedPicks: ["ksante", "kindred", "azir", "jinx", "rakan"] } : game,
      ),
    };
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    const emptyProjection = stressTestPlan(state, pools, 1);
    expect(emptyProjection.projected).toBe(true);
    expect(emptyProjection.repairs.some((item) => item.survivesSameDisruption || item.preventsSameDisruption)).toBe(true);
    const preventing = emptyProjection.repairs.find((item) => item.preventsSameDisruption);
    expect(preventing?.disruptionOutcomeAfterRepair).toBe("invalid-disruption");
    const result = stressTestPlan(prepared, pools, 1);
    expect(result.projected).toBe(true);
    expect(result.status).toBe("breaks-after-tested-actions");
    expect(result.testedDisruptions).toBeGreaterThan(0);
    const repair = result.repairs.find((item) => item.survivesSameDisruption);
    expect(repair).toBeTruthy();
    const preview = previewRepair(prepared, repair!);
    const disrupted = applyDisruptionForPreview(preview, result.breakingDisruptions[0]);
    expect(disrupted).not.toBeNull();
    expect(evaluatePlanFeasibility(disrupted!, pools).feasible).toBe(true);
  });

  it("does not describe a zero-action budget as a missing opponent action", () => {
    const { state, pools } = lockedExercise();
    const result = stressTestPlan(state, pools, 0);
    expect(result.testedDisruptions).toBe(0);
    expect(result.explanation).toMatch(/no extra opponent interference/i);
    expect(result.explanation).not.toMatch(/no legal opponent action/i);
  });

  it("checks a two-action budget and labels a bounded pair search when the bound is hit", () => {
    const { state, pools } = lockedExercise();
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    const result = stressTestPlan(prepared, pools, 2);
    expect(result.testedDisruptions).toBeGreaterThan(0);
    expect(result.explanation).not.toMatch(/win probability/i);
    if (result.bounded) {
      expect(result.searchCoverage).toMatch(/bound/i);
    }
    if (result.breakingDisruptions.length > 1) {
      expect(result.minimumBreakingBudget).toBe(2);
    }
  });

  it("labels survival as a tested-scenario count", () => {
    const { state, pools } = lockedExercise();
    const result = stressTestPlan(state, pools, 1);
    expect(result.searchCoverage).toMatch(/scenario count|already infeasible|budget/);
    expect(["survives-tested-actions", "breaks-after-tested-actions", "already-impossible"]).toContain(result.status);
    expect(result.explanation).not.toMatch(/win probability/i);
  });
});

const countingPools = {
  c9: {
    top: ["ksante", "renekton"],
    jungle: ["maokai", "vi"],
    mid: ["azir", "ryze"],
    bot: ["jinx", "aphelios"],
    support: ["alistar", "lulu"],
  } satisfies RolePools,
  opponent: {
    top: ["ornn"],
    jungle: ["skarner"],
    mid: ["ahri"],
    bot: ["varus"],
    support: ["rell"],
  } satisfies RolePools,
};

function emptyBo3() {
  return createEmptySeries({ format: "Bo3", opponentId: "fly", patch: "15.22" });
}

function assertMatchesIndependentReference(
  state: ReturnType<typeof emptyBo3>,
  pools: { c9: RolePools; opponent: RolePools | null },
  budget: 0 | 1 | 2,
  label: string,
) {
  const production = stressTestPlan(state, pools, budget);
  const reference = referenceStressEvaluate(state, pools, budget);
  if (!reference.baselineFeasible) {
    expect(production.status, label).toBe("already-impossible");
    expect(production.testedDisruptions, label).toBe(0);
    return;
  }
  expect(production.bounded, `${label} should be exhaustive`).toBe(false);
  expect(production.testedDisruptions, `${label} tested`).toBe(reference.tested);
  expect(production.survivedDisruptions, `${label} survived`).toBe(reference.survived);
  expect(production.breakingDisruptionCount, `${label} broken`).toBe(reference.broken);
  expect(production.opponentInfeasibleDisruptions, `${label} opp-infeasible`).toBe(reference.opponentInfeasible);
  expect(production.singleActionBreaks, `${label} single`).toBe(reference.singleActionBreaks);
  expect(production.twoActionBreaks, `${label} two`).toBe(reference.twoActionBreaks);
  expect(production.testedDisruptions, `${label} invariant`).toBe(
    production.survivedDisruptions + production.brokenDisruptions,
  );
  expect(production.generatedCandidates, `${label} candidate partition`).toBe(
    production.testedDisruptions
    + production.opponentInfeasibleDisruptions
    + production.invalidDisruptions
    + production.equivalentOrderingsCollapsed
    + production.insufficientInfoDisruptions
    + production.unevaluatedDisruptions,
  );

  // Compare exact individual scenario identities and outcomes, not only totals.
  const prodValidKeys = new Set(production.evaluatedSets.map((set) => referenceCanonicalKey(set)));
  const prodOppInfKeys = new Set(production.opponentInfeasibleSets.map((set) => referenceCanonicalKey(set)));
  const refValidKeys = new Set(
    [...reference.outcomesByKey.entries()]
      .filter(([, outcome]) => outcome === "valid-survives" || outcome === "valid-breaks-c9")
      .map(([key]) => key),
  );
  expect(prodValidKeys, `${label} valid scenario identities`).toEqual(refValidKeys);
  expect(prodOppInfKeys, `${label} opp-infeasible identities`).toEqual(reference.opponentInfeasibleKeys);

  for (const set of production.evaluatedSets) {
    const key = referenceCanonicalKey(set);
    const prodOutcome = classifyDisruption(state, set, pools).outcome;
    const refOutcome = reference.outcomesByKey.get(key);
    expect(prodOutcome, `${label} outcome for ${key}`).toBe(refOutcome);
  }
}

describe("stress-test accounting", () => {
  it("excludes the four opponent-infeasible pairs on the default Game 5 tradeoff demo", () => {
    const state = createBo5TradeoffPlan();
    const pools = bo5TradeoffRolePools();

    const b1 = stressTestPlan(state, pools, 1);
    expect(b1.testedDisruptions).toBe(15);
    expect(b1.survivedDisruptions).toBe(12);
    expect(b1.breakingDisruptionCount).toBe(3);
    expect(b1.opponentInfeasibleDisruptions).toBe(0);

    const b2 = stressTestPlan(state, pools, 2);
    expect(b2.testedDisruptions).toBe(114);
    expect(b2.survivedDisruptions).toBe(68);
    expect(b2.breakingDisruptionCount).toBe(46);
    expect(b2.singleActionBreaks).toBe(3);
    expect(b2.twoActionBreaks).toBe(43);
    expect(b2.opponentInfeasibleDisruptions).toBe(4);
    expect(b2.testedDisruptions).toBe(b2.survivedDisruptions + b2.brokenDisruptions);

    const excludedKeys = b2.opponentInfeasibleSets
      .map((set) => disruptionSetKey(set, false))
      .sort((a, b) => a.localeCompare(b));
    expect(excludedKeys).toEqual([
      "g5:pick:caitlyn|g5:pick:samira",
      "g5:pick:graves|g5:pick:kindred",
      "g5:pick:graves|g5:pick:nidalee",
      "g5:pick:kindred|g5:pick:nidalee",
    ]);

    for (const set of b2.opponentInfeasibleSets) {
      expect(referenceClassify(state, set, pools)).toBe("opponent-infeasible");
    }
    for (const set of b2.evaluatedSets) {
      expect(referenceClassify(state, set, pools)).not.toBe("opponent-infeasible");
    }
    assertMatchesIndependentReference(state, pools, 1, "default-game5-b1");
  });

  it("counts every two-action break instead of collapsing them to one witness", () => {
    const state = emptyBo3();
    const result = stressTestPlan(state, countingPools, 2);
    assertMatchesIndependentReference(state, countingPools, 2, "counting-pools-b2");
    expect(result.testedDisruptions).toBe(result.survivedDisruptions + result.brokenDisruptions);
    expect(result.breakingDisruptionCount).toBeGreaterThan(1);
    expect(result.breakingDisruptionCount).not.toBe(1);
    expect(result.twoActionBreaks).toBe(result.breakingDisruptionCount);
    expect(result.storedWitnessCount).toBeLessThanOrEqual(result.breakingDisruptionCount);
  });

  it("reports zero tested actions for budget 0 and an already feasible empty plan", () => {
    const result = stressTestPlan(emptyBo3(), countingPools, 0);
    expect(result.testedDisruptions).toBe(0);
    expect(result.survivedDisruptions).toBe(0);
    expect(result.breakingDisruptionCount).toBe(0);
  });

  it("counts multiple single-action failures", () => {
    const pools = {
      c9: {
        top: ["ksante"],
        jungle: ["vi"],
        mid: ["azir"],
        bot: ["jinx"],
        support: ["lulu", "alistar"],
      } satisfies RolePools,
      opponent: countingPools.opponent,
    };
    const result = stressTestPlan(emptyBo3(), pools, 1);
    expect(result.singleActionBreaks).toBeGreaterThan(1);
    expect(result.breakingDisruptionCount).toBe(result.singleActionBreaks);
    expect(result.testedDisruptions).toBe(result.survivedDisruptions + result.brokenDisruptions);
  });

  it("keeps mixed single-action and two-action failures separate", () => {
    const pools = {
      c9: {
        top: ["ksante"],
        jungle: ["vi"],
        mid: ["azir"],
        bot: ["jinx", "aphelios"],
        support: ["lulu"],
      } satisfies RolePools,
      opponent: countingPools.opponent,
    };
    const result = stressTestPlan(emptyBo3(), pools, 2);
    expect(result.singleActionBreaks).toBeGreaterThan(0);
    expect(result.breakingDisruptionCount).toBe(result.singleActionBreaks + result.twoActionBreaks);
    expect(result.testedDisruptions).toBe(result.survivedDisruptions + result.brokenDisruptions);
  });

  it("reports all surviving or already impossible plans without fabricating breaks", () => {
    const wide = {
      c9: {
        top: ["ksante", "renekton", "gnar"],
        jungle: ["maokai", "vi", "sejuani"],
        mid: ["azir", "ryze", "orianna"],
        bot: ["jinx", "aphelios", "ezreal"],
        support: ["alistar", "lulu", "braum"],
      } satisfies RolePools,
      opponent: countingPools.opponent,
    };
    const surviving = stressTestPlan(emptyBo3(), wide, 1);
    expect(surviving.status).toBe("survives-tested-actions");
    expect(surviving.breakingDisruptionCount).toBe(0);
    expect(surviving.testedDisruptions).toBe(surviving.survivedDisruptions);

    const impossible = stressTestPlan(emptyBo3(), {
      c9: { top: [], jungle: [], mid: [], bot: [], support: [] },
      opponent: countingPools.opponent,
    }, 1);
    expect(impossible.status).toBe("already-impossible");
    expect(impossible.testedDisruptions).toBe(0);
  });

  it("treats the shared Vi fixture as already impossible", () => {
    const result = stressTestPlan(emptyBo3(), {
      c9: { top: ["ksante"], jungle: ["vi"], mid: ["azir"], bot: ["jinx"], support: ["lulu"] },
      opponent: { top: ["ornn"], jungle: ["vi"], mid: ["ahri"], bot: ["varus"], support: ["rell"] },
    }, 1);
    expect(result.status).toBe("already-impossible");
    expect(result.witness?.explanation).toMatch(/Both teams require Vi for jungle/);
  });

  it("is deterministic across repeated evaluation and candidate order", () => {
    const first = stressTestPlan(emptyBo3(), countingPools, 2);
    const second = stressTestPlan(emptyBo3(), countingPools, 2);
    expect(second).toEqual(first);
    const reversed = {
      c9: {
        top: [...countingPools.c9.top].reverse(),
        jungle: [...countingPools.c9.jungle].reverse(),
        mid: [...countingPools.c9.mid].reverse(),
        bot: [...countingPools.c9.bot].reverse(),
        support: [...countingPools.c9.support].reverse(),
      },
      opponent: countingPools.opponent,
    };
    const third = stressTestPlan(emptyBo3(), reversed, 2);
    expect(third.testedDisruptions).toBe(first.testedDisruptions);
    expect(third.breakingDisruptionCount).toBe(first.breakingDisruptionCount);
    expect(third.evaluatedSets).toHaveLength(first.testedDisruptions);
  });

  it("compares a repair against the original tested disruption sets", () => {
    const { state, pools } = lockedExercise();
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    const original = stressTestPlan(prepared, pools, 1);
    const repair = original.repairs[0];
    expect(repair).toBeTruthy();
    const repaired = previewRepair(prepared, repair);
    const repairedSearch = stressTestPlan(repaired, pools, 1);
    const matched = compareMatchedDisruptions(repaired, original.evaluatedSets, pools, repairedSearch);
    expect(original.evaluatedSets).toHaveLength(original.testedDisruptions);
    expect(matched.matchedTested + matched.noLongerLegal).toBe(original.testedDisruptions);
    expect(matched.matchedTested).toBe(matched.matchedSurvived + matched.matchedBroken);
  });

  it("exposes deduplicated union candidateRepairs across multiple budget-1 breaking scenarios", () => {
    const { state, pools } = lockedExercise();
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    const res = stressTestPlan(prepared, pools, 1);
    expect(res.singleActionBreaks).toBeGreaterThan(1);
    expect(res.candidateRepairs.length).toBeGreaterThan(res.repairs.length);
    const editKeys = res.candidateRepairs.map(
      (r) =>
        `g${r.gameIndex}:${[...r.changes]
          .map((c) => `${c.outgoingChampionId ?? "none"}->${c.incomingChampionId}`)
          .sort((a, b) => a.localeCompare(b))
          .join(",")}`,
    );
    expect(new Set(editKeys).size).toBe(editKeys.length);
    // Every repair in the single-representative list must be present in candidateRepairs,
    // and re-evaluating each repair against its own forDisruptions must match disruptionOutcomeAfterRepair.
    for (const r of res.repairs) {
      const k = `g${r.gameIndex}:${[...r.changes]
        .map((c) => `${c.outgoingChampionId ?? "none"}->${c.incomingChampionId}`)
        .sort((a, b) => a.localeCompare(b))
        .join(",")}`;
      expect(editKeys).toContain(k);
    }
    for (const r of res.candidateRepairs) {
      expect(r.forDisruptions.length).toBeGreaterThan(0);
      const outcome = classifyDisruption(previewRepair(prepared, r), r.forDisruptions, pools).outcome;
      expect(outcome).toBe(r.disruptionOutcomeAfterRepair);
    }
  });

  it("matches an independent brute-force reference on seeded small pools", () => {
    let seed = 20261229;
    const next = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed;
    };
    const catalog = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];
    const shuffle = (arr: string[]) => {
      const ids = [...arr];
      for (let i = ids.length - 1; i > 0; i -= 1) {
        const j = next() % (i + 1);
        [ids[i], ids[j]] = [ids[j], ids[i]];
      }
      return ids;
    };

    for (let trial = 0; trial < 30; trial += 1) {
      const c9Ids = shuffle(catalog);
      const oppIds = trial % 3 === 0 ? c9Ids : shuffle(catalog);
      const c9: RolePools = {
        top: c9Ids.slice(0, 1 + (next() % 2)),
        jungle: c9Ids.slice(2, 3 + (next() % 2)),
        mid: c9Ids.slice(4, 5 + (next() % 2)),
        bot: c9Ids.slice(6, 7 + (next() % 2)),
        support: c9Ids.slice(8, 9 + (next() % 2)),
      };
      // Include occasional flex overlap and shared pools.
      if (trial % 4 === 0) {
        c9.support = [...c9.support, c9.top[0]];
      }
      const opponent: RolePools | null = trial % 7 === 0
        ? null
        : {
            top: oppIds.slice(0, 1 + (next() % 2)),
            jungle: oppIds.slice(2, 3 + (next() % 2)),
            mid: oppIds.slice(4, 5 + (next() % 2)),
            bot: oppIds.slice(6, 7 + (next() % 2)),
            support: oppIds.slice(8, 9 + (next() % 2)),
          };
      const base = emptyBo3();
      const state = trial % 5 === 0
        ? {
            ...base,
            games: base.games.map((game) => game.gameIndex === 1
              ? {
                  ...game,
                  plannedPicks: [c9.top[0]],
                  priorityBans: trial % 10 === 0 ? [catalog[11]] : [],
                }
              : game),
          }
        : base;
      const pools = { c9, opponent };
      expect(evaluatePlanFeasibility(state, pools).feasible, `trial-${trial}-seed-${seed}`).toBe(
        referencePlanFeasible(state, pools),
      );
      assertMatchesIndependentReference(state, pools, 2, `trial-${trial}-seed-${seed}`);
    }
  });

  it("handles opponent-only conflicts, flex reassignment, contestable planned picks, and unknown pools", () => {
    // 1. Two exclusive-role opponent picks -> opponent-infeasible, not a C9 break
    const oppConflictPools = {
      c9: { top: ["a", "b"], jungle: ["c"], mid: ["d"], bot: ["e"], support: ["f"] } satisfies RolePools,
      opponent: { top: ["g"], jungle: ["h"], mid: ["i"], bot: ["j", "k"], support: ["l"] } satisfies RolePools,
    };
    expect(classifyDisruption(emptyBo3(), [
      { kind: "pick", championId: "j", gameIndex: 1 },
      { kind: "pick", championId: "k", gameIndex: 1 },
    ], oppConflictPools).outcome).toBe("opponent-infeasible");
    assertMatchesIndependentReference(emptyBo3(), oppConflictPools, 2, "opp-exclusive-conflict");

    // 2. Two flex champions sharing roles -> BOTH can be legally retained!
    const flexPools = {
      c9: { top: ["a"], jungle: ["b"], mid: ["c"], bot: ["d"], support: ["e"] } satisfies RolePools,
      opponent: { top: ["f", "g"], jungle: ["f", "g"], mid: ["h"], bot: ["i"], support: ["j"] } satisfies RolePools,
    };
    expect(classifyDisruption(emptyBo3(), [
      { kind: "pick", championId: "f", gameIndex: 1 },
      { kind: "pick", championId: "g", gameIndex: 1 },
    ], flexPools).outcome).toBe("valid-survives");
    assertMatchesIndependentReference(emptyBo3(), flexPools, 2, "flex-reassignment");

    // 3. Contestable unlocked C9 preference can still be picked by the opponent
    const contestedPools = {
      c9: { top: ["a"], jungle: ["b", "c"], mid: ["d"], bot: ["e"], support: ["f"] } satisfies RolePools,
      opponent: { top: ["g"], jungle: ["b", "h"], mid: ["i"], bot: ["j"], support: ["k"] } satisfies RolePools,
    };
    const contestedState = {
      ...emptyBo3(),
      games: emptyBo3().games.map((g) => g.gameIndex === 1 ? { ...g, plannedPicks: ["b"] } : g),
    };
    expect(classifyDisruption(contestedState, [{ kind: "pick", championId: "b", gameIndex: 1 }], contestedPools).outcome)
      .toBe("valid-breaks-c9");
    assertMatchesIndependentReference(contestedState, contestedPools, 2, "contestable-preference");

    // 4. Unknown opponent pools explicitly report unavailable scope and do not fabricate feasibility
    const unknownOpp = stressTestPlan(emptyBo3(), { c9: countingPools.c9, opponent: null }, 1);
    expect(unknownOpp.opponentFeasibilityScope).toBe("unavailable");
    expect(unknownOpp.searchCoverage).toMatch(/opponent role pools are unavailable/i);
    assertMatchesIndependentReference(emptyBo3(), { c9: countingPools.c9, opponent: null }, 2, "unknown-opp");
  });

  it("distinguishes matched valid sets, no-longer-legal sets, and newly opponent-infeasible sets in repair comparison", () => {
    const { state, pools } = lockedExercise();
    const prepared = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"] }
        : game),
    };
    const original = stressTestPlan(prepared, pools, 1);
    const repair = original.repairs[0];
    expect(repair).toBeTruthy();
    const repaired = previewRepair(prepared, repair);
    const repairedSearch = stressTestPlan(repaired, pools, 1);
    const matched = compareMatchedDisruptions(repaired, original.evaluatedSets, pools, repairedSearch);
    expect(matched.matchedTested + matched.noLongerLegal + matched.newlyOpponentInfeasible + matched.insufficientInfo)
      .toBe(original.evaluatedSets.length);
    expect(matched.matchedTested).toBe(matched.matchedSurvived + matched.matchedBroken);
  });

  it("identifies a repair that makes a disruption invalid rather than calling it an ordinary survival", () => {
    const state = createBo5TradeoffPlan();
    const pools = bo5TradeoffRolePools();
    const original = stressTestPlan(state, pools, 1);
    const apheliosBanRepair = original.repairs.find(
      (repair) => repair.gameIndex === 4 && repair.incomingChampionId === "aphelios",
    );
    expect(apheliosBanRepair).toBeTruthy();
    expect(apheliosBanRepair!.survivesSameDisruption).toBe(false);
    expect(apheliosBanRepair!.preventsSameDisruption).toBe(true);
    expect(apheliosBanRepair!.disruptionOutcomeAfterRepair).toBe("invalid-disruption");
  });

  it("counts a plan that every legal one-action disruption breaks", () => {
    const pools = {
      c9: {
        top: ["ksante"],
        jungle: ["vi"],
        mid: ["azir"],
        bot: ["jinx"],
        support: ["lulu"],
      } satisfies RolePools,
      opponent: null,
    };
    const result = stressTestPlan(emptyBo3(), pools, 1);
    expect(result.status).toBe("breaks-after-tested-actions");
    expect(result.survivedDisruptions).toBe(0);
    expect(result.breakingDisruptionCount).toBe(result.testedDisruptions);
    expect(result.testedDisruptions).toBeGreaterThan(0);
  });

  it("does not double-count duplicate pool entries or illegal preview sets", () => {
    const duplicated = {
      c9: {
        top: ["ksante", "ksante", "renekton"],
        jungle: ["maokai", "vi"],
        mid: ["azir", "ryze"],
        bot: ["jinx", "aphelios"],
        support: ["alistar", "lulu"],
      } satisfies RolePools,
      opponent: countingPools.opponent,
    };
    const unique = stressTestPlan(emptyBo3(), countingPools, 1);
    const repeated = stressTestPlan(emptyBo3(), duplicated, 1);
    expect(repeated.testedDisruptions).toBe(unique.testedDisruptions);
    expect(applyDisruptionsForPreview(emptyBo3(), [
      { kind: "ban", championId: "ksante", gameIndex: 1 },
      { kind: "ban", championId: "ksante", gameIndex: 1 },
    ])).toBeNull();
  });

  it("keeps flex reassignment inside the stress feasibility check", () => {
    const pools = {
      c9: {
        top: ["maokai", "ksante"],
        jungle: ["maokai", "vi"],
        mid: ["azir"],
        bot: ["jinx"],
        support: ["lulu", "maokai"],
      } satisfies RolePools,
      opponent: countingPools.opponent,
    };
    expect(evaluatePlanFeasibility(emptyBo3(), pools).feasible).toBe(true);
    const result = stressTestPlan(emptyBo3(), pools, 1);
    expect(result.testedDisruptions).toBe(result.survivedDisruptions + result.brokenDisruptions);
  });
});
