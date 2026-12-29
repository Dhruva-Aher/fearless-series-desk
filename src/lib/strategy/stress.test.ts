import { describe, expect, it } from "vitest";
import { createBo5TradeoffPlan, bo5TradeoffRolePools } from "@/lib/data/demo-plan";
import { createEmptySeries } from "@/lib/fearless/engine";
import { lockGame } from "@/lib/fearless/locks";
import type { RolePools } from "@/lib/scenario/feasibility";
import {
  applyDisruptionForPreview,
  applyDisruptionsForPreview,
  compareMatchedDisruptions,
  evaluatePlanFeasibility,
  previewRepair,
  stressTestPlan,
  type Disruption,
} from "./stress";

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
    expect(emptyProjection.repairs.some((item) => item.survivesSameDisruption)).toBe(true);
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

function candidateIds(pools: RolePools): string[] {
  return Array.from(new Set(Object.values(pools).flat())).sort((a, b) => a.localeCompare(b));
}

/** Independent enumerator: legal sets are those the preview applicator accepts. */
function referenceEvaluate(
  state: ReturnType<typeof emptyBo3>,
  pools: { c9: RolePools; opponent: RolePools | null },
  budget: 0 | 1 | 2,
) {
  const deny = Array.from(new Set([...candidateIds(pools.c9)])).sort((a, b) => a.localeCompare(b));
  const picks = pools.opponent ? candidateIds(pools.opponent) : deny;
  const candidates: Disruption[] = [];
  for (const championId of deny) {
    candidates.push({ kind: "ban", championId, gameIndex: 1 });
  }
  for (const championId of picks) {
    candidates.push({ kind: "pick", championId, gameIndex: 1 });
  }
  let tested = 0;
  let survived = 0;
  let broken = 0;
  const consider = (disruptions: Disruption[]) => {
    const next = applyDisruptionsForPreview(state, disruptions);
    if (!next) return;
    tested += 1;
    if (evaluatePlanFeasibility(next, pools).feasible) survived += 1;
    else broken += 1;
  };
  if (budget >= 1) {
    for (const disruption of candidates) consider([disruption]);
  }
  if (budget >= 2) {
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i + 1; j < candidates.length; j += 1) {
        const forward = [candidates[i], candidates[j]];
        const reverse = [candidates[j], candidates[i]];
        const forwardState = applyDisruptionsForPreview(state, forward);
        const reverseState = applyDisruptionsForPreview(state, reverse);
        if (!forwardState && !reverseState) continue;
        if (forwardState && reverseState) {
          const forwardOk = evaluatePlanFeasibility(forwardState, pools).feasible;
          const reverseOk = evaluatePlanFeasibility(reverseState, pools).feasible;
          if (forwardOk === reverseOk) {
            consider(forward);
            continue;
          }
        }
        if (forwardState) consider(forward);
        if (reverseState) consider(reverse);
      }
    }
  }
  return { tested, survived, broken };
}

describe("stress-test accounting", () => {
  it("counts every two-action break instead of collapsing them to one witness", () => {
    const state = emptyBo3();
    const result = stressTestPlan(state, countingPools, 2);
    const reference = referenceEvaluate(state, countingPools, 2);
    expect(result.testedDisruptions).toBe(reference.tested);
    expect(result.survivedDisruptions).toBe(reference.survived);
    expect(result.breakingDisruptionCount).toBe(reference.broken);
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

  it("matches an independent reference on seeded small pools", () => {
    let seed = 20261229;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };
    const catalog = ["ksante", "renekton", "maokai", "vi", "azir", "ryze", "jinx", "aphelios", "alistar", "lulu"];
    for (let trial = 0; trial < 12; trial += 1) {
      const pick = (count: number) => {
        const ids = [...catalog];
        for (let i = ids.length - 1; i > 0; i -= 1) {
          const j = next() % (i + 1);
          [ids[i], ids[j]] = [ids[j], ids[i]];
        }
        return ids.slice(0, count);
      };
      const chosen = pick(8);
      const pools = {
        c9: {
          top: [chosen[0], chosen[1]],
          jungle: [chosen[2]],
          mid: [chosen[3]],
          bot: [chosen[4]],
          support: [chosen[5], chosen[6]],
        } satisfies RolePools,
        opponent: countingPools.opponent,
      };
      const state = emptyBo3();
      const production = stressTestPlan(state, pools, 2);
      if (production.status === "already-impossible") continue;
      const reference = referenceEvaluate(state, pools, 2);
      expect(production.testedDisruptions).toBe(reference.tested);
      expect(production.survivedDisruptions).toBe(reference.survived);
      expect(production.breakingDisruptionCount).toBe(reference.broken);
    }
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
