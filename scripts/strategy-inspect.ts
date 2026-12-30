import { readFileSync } from "node:fs";
import path from "node:path";
import {
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
  createReserveResiliencePlan,
  reserveResilienceRolePools,
} from "../src/lib/data/demo-plan";
import { discoverEarlierGameCounterfactuals, evaluatePlanFeasibility, stressTestPlan } from "../src/lib/strategy/stress";
import type { RolePools } from "../src/lib/scenario/feasibility";
import type { SeriesState } from "../src/lib/types";

interface PlanFile {
  state: SeriesState;
  pools: { c9: RolePools; opponent: RolePools | null };
  budget?: 0 | 1 | 2;
}

function loadInput(args: string[]): { label: string; state: SeriesState; pools: { c9: RolePools; opponent: RolePools | null }; budget: 0 | 1 | 2; json: boolean; search: boolean } {
  const json = args.includes("--json");
  const search = args.includes("--counterfactuals");
  const budgetIdx = args.indexOf("--budget");
  const budgetVal = budgetIdx >= 0 ? Number(args[budgetIdx + 1]) : 1;
  const budget: 0 | 1 | 2 = budgetVal === 2 ? 2 : budgetVal === 0 ? 0 : 1;

  const demoIdx = args.indexOf("--demo");
  if (demoIdx >= 0) {
    const which = args[demoIdx + 1] ?? "tl-resilience";
    if (which === "game5-tradeoff") {
      return {
        label: "Game 5 tradeoff exercise (Sejuani vs Kindred)",
        state: createBo5TradeoffPlan(),
        pools: bo5TradeoffRolePools(),
        budget,
        json,
        search,
      };
    }
    return {
      label: "Team Liquid resilience flex exercise (G1 Karma)",
      state: createReserveResiliencePlan("karma", "tl"),
      pools: reserveResilienceRolePools(),
      budget,
      json,
      search,
    };
  }

  const fileArg = args.find((a) => !a.startsWith("--") && a.endsWith(".json"));
  if (!fileArg) {
    return {
      label: "Team Liquid resilience flex exercise (G1 Karma)",
      state: createReserveResiliencePlan("karma", "tl"),
      pools: reserveResilienceRolePools(),
      budget,
      json,
      search,
    };
  }
  const parsed = JSON.parse(readFileSync(path.resolve(process.cwd(), fileArg), "utf8")) as PlanFile;
  return {
    label: fileArg,
    state: parsed.state,
    pools: parsed.pools,
    budget: parsed.budget ?? budget,
    json,
    search,
  };
}

const input = loadInput(process.argv.slice(2));
const feasibility = evaluatePlanFeasibility(input.state, input.pools);
const stress = stressTestPlan(input.state, input.pools, input.budget);
const counterfactuals = input.search
  ? discoverEarlierGameCounterfactuals(input.state, input.pools, input.budget, 5)
  : [];

const report = {
  tool: "fearless-series-desk-strategy-inspector",
  label: input.label,
  feasible: feasibility.feasible,
  status: stress.status,
  budget: input.budget,
  testedDisruptions: stress.testedDisruptions,
  survivedDisruptions: stress.survivedDisruptions,
  breakingDisruptionCount: stress.breakingDisruptionCount,
  opponentInfeasibleExcluded: stress.opponentInfeasibleDisruptions,
  witness: stress.witness?.explanation ?? null,
  breakingSets: stress.breakingSets.map((s) =>
    s.disruptions.map((d) => `G${d.gameIndex} ${d.kind} ${d.championId}`).join(" + "),
  ),
  candidateRepairsCount: stress.candidateRepairs.length,
  counterfactuals: counterfactuals.map((c) => ({
    gameIndex: c.gameIndex,
    outgoing: c.outgoingChampionId,
    incoming: c.incomingChampionId,
    beforeBroken: c.beforeBroken,
    afterBroken: c.afterBroken,
    reduction: c.reduction,
  })),
};

if (input.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`=== Fearless Series Desk — Strategy Inspector ===`);
  console.log(`Plan:      ${report.label}`);
  console.log(`Feasible:  ${report.feasible ? "YES" : "NO"} (${report.status})`);
  console.log(`Budget ${report.budget}:  ${report.testedDisruptions} valid | ${report.survivedDisruptions} survived | ${report.breakingDisruptionCount} breaking | ${report.opponentInfeasibleExcluded} opp-infeasible excluded`);
  if (report.witness) console.log(`Witness:   ${report.witness}`);
  if (report.breakingSets.length > 0) {
    console.log(`Breaks:    ${report.breakingSets.slice(0, 6).join(", ")}${report.breakingSets.length > 6 ? ` (+${report.breakingSets.length - 6} more)` : ""}`);
  }
  if (report.counterfactuals.length > 0) {
    console.log(`Counterfactual swaps discovered (original locked draft untouched):`);
    for (const c of report.counterfactuals) {
      console.log(`  - G${c.gameIndex}: ${c.outgoing} -> ${c.incoming} (${c.beforeBroken} -> ${c.afterBroken}, -${c.reduction})`);
    }
  }
}

process.exit(report.feasible ? 0 : 1);
