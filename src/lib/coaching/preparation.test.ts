import { describe, expect, it } from "vitest";
import { createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";
import { lockGame } from "@/lib/fearless/locks";
import { createReserveResiliencePlan, reserveResilienceRolePools } from "@/lib/data/demo-plan";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole, SeriesState } from "@/lib/types";
import { decidePreparation, exposure, type Decision } from "./preparation";
import { referenceDecision } from "./preparation-reference.test-helper";
import type { Readiness } from "./readiness";
import { rankRepairs } from "@/lib/strategy/rank-repairs";
import { searchRepairs } from "./search";

const ROLES: readonly CompetitiveRole[] = ["top", "jungle", "mid", "bot", "support"];
const IDS = [
  "aatrox", "ahri", "akali", "alistar", "amumu", "anivia", "annie", "aphelios", "ashe", "azir",
  "bard", "blitzcrank", "brand", "braum", "caitlyn", "camille", "corki", "darius", "diana", "draven",
];

function seeded(seed: number) {
  let value = seed >>> 0;
  const next = () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 2 ** 32;
  };
  return {
    int: (n: number) => Math.floor(next() * n),
    chance: (p: number) => next() < p,
    shuffle: <T,>(items: readonly T[]) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/** A locked Game 1 and an open Game 2, with overlapping pools on both sides. */
function fixture(seed: number) {
  const rng = seeded(seed);
  const order = rng.shuffle(IDS);
  const ours = order.slice(0, 5);
  const theirs = order.slice(5, 10);
  const spare = order.slice(10);
  const pool = (own: readonly string[], role: number): string[] =>
    [...new Set([own[role], ...rng.shuffle(spare).slice(0, rng.int(3)), ...(rng.chance(0.4) ? [own[rng.int(5)]] : [])])];
  const build = (own: readonly string[]) =>
    Object.fromEntries(ROLES.map((role, i) => [role, pool(own, i)])) as unknown as RolePools;
  const c9 = build(ours);
  const opponent = rng.chance(0.25) ? null : build(theirs);

  let state: SeriesState = createEmptySeries({ format: "Bo3", opponentId: "tl", patch: "15.22" });
  state = updateGamePlan(state, 1, { plannedPicks: ours, opponentPicks: theirs, priorityBans: [] });
  state = lockGame(state, 1);
  const free = rng.shuffle(spare);
  state = updateGamePlan(state, 2, {
    plannedPicks: rng.chance(0.3) ? [free[0]] : [],
    opponentPicks: rng.chance(0.3) ? [free[1]] : [],
    priorityBans: rng.chance(0.3) ? [free[2]] : [],
    ...(rng.chance(0.2) ? { opponentBans: [free[3]] } : {}),
  });

  const answers: Record<string, Readiness> = {};
  for (const role of ROLES) {
    for (const id of c9[role]) {
      const roll = rng.int(10);
      if (roll === 0) answers[`${id}:${role}`] = "unplayable";
      else if (roll === 1 || roll === 2) answers[`${id}:${role}`] = "practice";
      else if (roll === 3) answers[`${id}:${role}`] = "ready";
    }
  }
  return { state, pools: { c9, opponent }, answers };
}

const shape = (o: { fieldable: boolean; covered: number; breaking: number; void: number }) =>
  [o.fieldable, o.covered, o.breaking, o.void];

function agree(actual: Decision | null, expected: ReturnType<typeof referenceDecision>, label: string) {
  if (!actual || !expected) {
    expect(actual === null, label).toBe(expected === null);
    return;
  }
  expect(actual.universe.length, label).toBe(expected.universe.length);
  expect([...shape(actual.keep), actual.keep.introduced.length], label)
    .toEqual([...shape(expected.keep), expected.keep.introduced]);
  expect(
    [actual.best.fieldable, exposure(actual.best), actual.best.prepared.length, actual.best.edit !== null],
    label,
  ).toEqual([
    expected.best.fieldable,
    expected.best.breaking + expected.best.introduced,
    expected.best.prepared.length,
    expected.best.edit !== null,
  ]);
  expect(
    actual.readySwaps.map((e) => `${e.gameIndex}:${e.outgoingChampionId}:${e.incomingChampionId}`).sort(),
    label,
  ).toEqual(
    expected.better.filter((o) => o.kind === "swap").map((o) => `${o.edit!.gameIndex}:${o.edit!.out}:${o.edit!.into}`).sort(),
  );
}

describe("preparation decision against an independent brute-force reference", () => {
  it("agrees on 1,000 seeded drafts", { timeout: 300_000 }, async () => {
    const seen = { fixtures: 0, swap: 0, practice: 0, unfieldable: 0, noBetter: 0, introduced: 0, void: 0 };
    for (let seed = 1; seen.fixtures < 1000; seed += 1) {
      // Let the test runner's worker answer its parent during this long loop.
      if (seed % 25 === 0) await new Promise((resolve) => setImmediate(resolve));
      const { state, pools, answers } = fixture(seed);
      const expected = referenceDecision(state, pools, answers);
      const actual = decidePreparation(state, pools, answers, 1);
      agree(actual, expected, `seed ${seed}`);
      if (!actual) continue;
      seen.fixtures += 1;
      if (actual.best.edit) seen.swap += 1;
      if (actual.best.prepared.length) seen.practice += 1;
      if (!actual.keep.fieldable) seen.unfieldable += 1;
      if (actual.best.kind === "keep") seen.noBetter += 1;
      if (actual.alternatives.some((o) => o.introduced.length)) seen.introduced += 1;
      if (actual.alternatives.some((o) => o.void)) seen.void += 1;
      for (const chosen of actual.best.prepared) expect(answers[chosen.key], `seed ${seed}`).toBe("practice");
    }
    console.log("preparation reference coverage", JSON.stringify(seen));
    // The comparison is only worth something if these cases actually occur.
    for (const [name, count] of Object.entries(seen)) expect(count, name).toBeGreaterThan(20);
  });
});

describe("the worked Game 5 example", () => {
  const plan = createReserveResiliencePlan();
  const pools = reserveResilienceRolePools();
  const decide = (answers: Record<string, Readiness>) => decidePreparation(plan, pools, answers, 1)!;

  it("finds Karma to Bard when nothing is ruled out", () => {
    const { keep, best } = decide({});
    expect([keep.breaking, best.edit?.incomingChampionId, exposure(best)]).toEqual([3, "bard", 0]);
  });

  it("needs both supports: ruling out either leaves no swap that helps", () => {
    for (const key of ["bard:support", "milio:support"]) expect(decide({ [key]: "unplayable" }).best.kind).toBe("keep");
  });

  it("does not count a swap that only makes an opponent ban impossible", () => {
    // Spending Gnar early "removes" the Gnar ban without covering anything more.
    const { readySwaps } = decide({ "bard:support": "unplayable" });
    expect(readySwaps.map((e) => e.incomingChampionId)).not.toContain("gnar");
  });

  it("names the practice that restores a swap", () => {
    const { best } = decide({ "bard:support": "practice" });
    expect([best.kind, best.prepared.map((c) => c.key), exposure(best)]).toEqual(["practice-swap", ["bard:support"], 0]);
  });

  it("asks the coach to confirm what the recommendation depends on", () => {
    expect(decide({}).unconfirmed.map((c) => c.key)).toEqual(expect.arrayContaining(["bard:support", "milio:support"]));
  });
});

describe("the search's cache", () => {
  it("does not change any result", () => {
    const state = createReserveResiliencePlan();
    const pools = reserveResilienceRolePools();
    const readiness = { "bard:support": "practice", "milio:support": "practice" } as const;
    const repairs = rankRepairs(state, pools, 1);
    const decision = decidePreparation(state, pools, readiness, 1, repairs.map((r) => r.edit));
    expect(searchRepairs({ requestId: 1, state, pools, budget: 1, readiness })).toEqual({ requestId: 1, repairs, decision });
  });
});
