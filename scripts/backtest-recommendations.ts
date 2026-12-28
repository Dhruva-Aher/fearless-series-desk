import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OPPONENTS } from "@/lib/data/opponents";
import { loadLocalGridDrafts } from "@/lib/grid/local-files";
import { runNestedChronologicalBacktest, runWalkForwardBacktest } from "@/lib/analytics/backtest";
import type { BacktestModel, NestedBacktestResult, TargetMetrics } from "@/lib/analytics/backtest";
import { RECOMMENDATION_MODEL_IDS, recommendationModelName } from "@/lib/analytics/models";

const root = process.cwd();
const previousModels: BacktestModel[] = ["global", "opponent", "game", "recent", "legacy", "hierarchical"];

function percent(value: number | null): string {
  return value === null ? "not available" : `${(value * 100).toFixed(1)}%`;
}

function markdownTable<Model extends string>(
  title: string,
  models: readonly Model[],
  results: Record<Model, TargetMetrics>,
  name: (model: Model) => string = (model) => model,
): string {
  const rows = models.map((model) => {
    const metric = results[model];
    const interval = metric.top1.seriesBootstrap95;
    const ci = interval ? `${percent(interval.lower)}–${percent(interval.upper)}` : "not available";
    return `| ${name(model)} | ${metric.decisions} | ${percent(metric.candidateCoverage)} | ${percent(metric.targetCandidateCoverage)} | ${percent(metric.callCoverage)} (${metric.headlineCalls}/${metric.decisions}) | ${percent(metric.top1.rate)} (${metric.top1.hits}/${metric.decisions}) | ${ci} | ${percent(metric.top3.rate)} (${metric.top3.hits}/${metric.decisions}) | ${percent(metric.top5.rate)} (${metric.top5.hits}/${metric.decisions}) | ${metric.meanReciprocalRank.toFixed(3)} | ${percent(metric.precisionAt3)} | ${percent(metric.headlinePrecision)} (${metric.headlineHits}/${metric.headlineCalls}) | ${percent(metric.brier.score)} (n=${metric.brier.candidateObservations}) |`;
  });
  return [
    `### ${title}`,
    "",
    "| Model | Decisions | Candidate coverage | Target coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...rows,
  ].join("\n");
}

async function main() {
  const datasets = [];
  for (const opponent of OPPONENTS) {
    const local = await loadLocalGridDrafts(opponent.id);
    if (!local) {
      throw new Error("Official local GRID data is unavailable; set STL_DATA_DIR or clone the authorized starter beside this repo.");
    }
    datasets.push({ opponentId: opponent.id, drafts: local.drafts });
  }
  const drafts = datasets.flatMap((dataset) => dataset.drafts);
  if (drafts.length === 0) {
    throw new Error("No official C9 GRID drafts were loaded; refusing to publish an empty evaluation.");
  }

  const result = runWalkForwardBacktest(drafts);
  const nested = runNestedChronologicalBacktest(drafts);
  const summary = {
    generatedAt: new Date().toISOString(),
    source: "Authorized local official GRID files; aggregate metrics only.",
    result,
    nested,
  };
  const dataPath = path.join(root, "src/lib/data/backtest-summary.json");
  const docsPath = path.join(root, "docs/BACKTEST.md");
  mkdirSync(path.dirname(dataPath), { recursive: true });
  mkdirSync(path.dirname(docsPath), { recursive: true });
  writeFileSync(dataPath, `${JSON.stringify(summary)}\n`);

  const priorPicks = markdownTable("Previously inspected benchmark · opponent champion picks", previousModels, result.test.pick);
  const priorBans = markdownTable("Previously inspected benchmark · opponent bans", previousModels, result.test.ban);
  const nestedPicks = markdownTable("Nested rolling-origin ablation · opponent champion picks", RECOMMENDATION_MODEL_IDS, nested.pick.models, recommendationModelName);
  const nestedBans = markdownTable("Nested rolling-origin ablation · opponent bans", RECOMMENDATION_MODEL_IDS, nested.ban.models, recommendationModelName);
  const paired = (target: NestedBacktestResult["pick"]) => {
    const result = target.pairedVsInnerSelectedSimple;
    const line = (label: string, value: typeof result.top1) => {
      const interval = value.seriesBootstrap95;
      const ci = interval ? `${(interval.lower * 100).toFixed(1)}%–${(interval.upper * 100).toFixed(1)}%` : "not estimable";
      return `- ${label}: difference ${value.meanDifference === null ? "not estimable" : `${(value.meanDifference * 100).toFixed(1)} pp`}, series-bootstrap 95% interval ${ci} (${value.decisions} decisions / ${value.series} series).`;
    };
    return [line("Top-1", result.top1), line("Top-3", result.top3), line("MRR", result.meanReciprocalRank), line("Brier", result.brier)].join("\n");
  };
  const doc = [
    "# Historical recommendation backtest",
    "",
    `Generated ${summary.generatedAt.slice(0, 10)} from ${result.data.games} official GRID game records across ${result.data.series} dated series (${result.data.from} to ${result.data.to}). The artifact contains aggregate metrics only; no match-level rows or identifiers are published.`,
    "",
    `The original chronological split used ${result.split.warmupSeries} warm-up series, ${result.split.validationSeries} validation series, and ${result.split.testSeries} evaluation series. This is the previously published and inspected benchmark, not an untouched test set. Original evaluation period: ${result.test.period.from}–${result.test.period.to}. Prior strength was selected by validation Brier score: ${result.priorStrength}.`,
    "",
    `The nested evaluation uses ${nested.outerSeries} outer series and ${nested.decisions} game decisions. Each outer series has at least ${nested.minimumPriorSeries} prior series; each model is selected on the previous ${nested.innerWindowSeries} series using Top-3 hit rate, then MRR, then a predefined simplicity order. Deployment model: picks=${nested.deploymentModelConfig.pickModel}, bans=${nested.deploymentModelConfig.banModel}; selected using ${nested.deploymentModelConfig.selectedFromSeries} recent validation series through ${nested.deploymentModelConfig.trainedThrough}.`,
    "The four legacy hierarchical ablations retain the published 20 pseudo-game prior; the new patch/game/population shrinkage candidates use the predeclared 10 pseudo-game strength.",
    "",
    "Targets are separate: any opponent pick in a target game and any opponent ban in a target game. They are full-game set membership, not exact next-action predictions; normalized records do not retain complete pick/ban action order. For target-series later games, only earlier completed games are included. Other training series must have an earlier calendar date; different series on the same date are conservatively excluded because exact event times are unavailable.",
    "",
    priorPicks,
    "",
    priorBans,
    "",
    nestedPicks,
    "",
    nestedBans,
    "",
    "## Nested selection versus inner-selected simple baseline",
    "",
    "Positive paired differences favor the nested model-selection procedure. Intervals resample outer series, preserving game-level dependence within a series.",
    "",
    "### Picks",
    paired(nested.pick),
    "",
    "### Bans",
    paired(nested.ban),
    "",
    "## Interpretation and limitations",
    "",
    "- The fixed ablation models are ranked on identical legal candidates; their predictions are full-game champion-set membership, not exact next actions. The selected model can vary by target and outer series.",
    "- After the first exploratory nested run, the simple-model comparison family was broadened to include the already-tested smoothed and time-decayed frequency models. The final nested comparison therefore reflects development feedback and is not an independent confirmation of that family definition.",
    "- The primary selection objective is Top-3 hit rate, with MRR and a predefined simplicity order as tie-breakers. All decision points are scored; the reported shortlist hit rates are not inflated by abstaining on difficult decisions.",
    "- Brier scores are included only where score and target share an unconditional game-level event definition. Availability-conditional rates are not scored as unconditional probabilities. No estimate is claimed to be calibrated without further validation.",
    "- The prior benchmark has been inspected during earlier development. Nested rolling-origin results use chronological inner selection, but repeated model development on this same 53-series dataset means they are not a genuinely unseen future test; a prospective evaluation is still needed.",
    "- This covers C9-versus-opponent history, not opponents' full league-wide histories. Player and role mappings are unavailable. Game-level rows within a series are dependent, so independent sample size is at most the number of outer series.",
    "- Raw full-game frequency is unconditional event set membership and naturally includes events absent because of Fearless restrictions or bans. The pre-draft-available denominator is a separate conditional behavior rate; it is not an unconditional probability or a prediction of which champions survive bans.",
    "- The 10-series decay half-life, 10 pseudo-games for partial pooling, and fixed equal-weight blends are predeclared experimental candidates rather than fitted claims of optimality. Results should be read as exploratory comparisons, not evidence that added complexity improves coaching outcomes.",
    `- ${result.data.unknownDateSeriesExcluded} series without a parseable calendar date were excluded from the legacy benchmark and rolling-origin windows.`,
    "",
  ].join("\n");
  writeFileSync(docsPath, doc);
  console.log(
    `Evaluated ${result.data.games} games from ${result.data.series} dated series; nested outer window has ${nested.outerSeries} series and ${nested.decisions} decisions. Deployment picks=${nested.deploymentModelConfig.pickModel}, bans=${nested.deploymentModelConfig.banModel}. Wrote aggregate results to ${dataPath} and ${docsPath}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});