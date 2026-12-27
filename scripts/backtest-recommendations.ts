import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OPPONENTS } from "@/lib/data/opponents";
import { loadLocalGridDrafts } from "@/lib/grid/local-files";
import { runWalkForwardBacktest } from "@/lib/analytics/backtest";
import type { BacktestModel, TargetMetrics } from "@/lib/analytics/backtest";

const root = process.cwd();
const models: BacktestModel[] = ["global", "opponent", "game", "recent", "legacy", "hierarchical"];

function percent(value: number | null): string {
  return value === null ? "not available" : `${(value * 100).toFixed(1)}%`;
}

function markdownTable(title: string, results: Record<BacktestModel, TargetMetrics>): string {
  const rows = models.map((model) => {
    const metric = results[model];
    const interval = metric.top1.seriesBootstrap95;
    const ci = interval ? `${percent(interval.lower)}–${percent(interval.upper)}` : "not available";
    return `| ${model} | ${metric.decisions} | ${percent(metric.candidateCoverage)} | ${percent(metric.callCoverage)} (${metric.headlineCalls}/${metric.decisions}) | ${percent(metric.top1.rate)} (${metric.top1.hits}/${metric.decisions}) | ${ci} | ${percent(metric.top3.rate)} (${metric.top3.hits}/${metric.decisions}) | ${percent(metric.top5.rate)} (${metric.top5.hits}/${metric.decisions}) | ${metric.meanReciprocalRank.toFixed(3)} | ${percent(metric.precisionAt3)} | ${percent(metric.headlinePrecision)} (${metric.headlineHits}/${metric.headlineCalls}) | ${percent(metric.brier.score)} (n=${metric.brier.candidateObservations}) |`;
  });
  return [
    `### ${title}`,
    "",
    "| Model | Decisions | Candidate coverage | Call coverage | Top-1 hit | Series-bootstrap 95% interval | Top-3 hit | Top-5 hit | MRR | P@3 | Headline precision | Brier |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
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
  const summary = {
    generatedAt: new Date().toISOString(),
    source: "Authorized local official GRID files; aggregate metrics only.",
    result,
  };
  const dataPath = path.join(root, "src/lib/data/backtest-summary.json");
  const docsPath = path.join(root, "docs/BACKTEST.md");
  mkdirSync(path.dirname(dataPath), { recursive: true });
  mkdirSync(path.dirname(docsPath), { recursive: true });
  writeFileSync(dataPath, `${JSON.stringify(summary)}\n`);

  const picks = markdownTable("Opponent champion picks", result.test.pick);
  const bans = markdownTable("Opponent bans", result.test.ban);
  const doc = [
    "# Historical recommendation backtest",
    "",
    `Generated ${summary.generatedAt.slice(0, 10)} from ${result.data.games} official GRID game records across ${result.data.series} dated series (${result.data.from} to ${result.data.to}). The artifact contains aggregate metrics only; no match-level rows or identifiers are published.`,
    "",
    `The chronological split used ${result.split.warmupSeries} warm-up series, ${result.split.validationSeries} validation series, and ${result.split.testSeries} untouched test series. Test period: ${result.test.period.from}–${result.test.period.to}. Prior strength selected on validation: ${result.priorStrength}. Validation Brier scores by prior strength: ${JSON.stringify(result.validationBrierByPriorStrength)}.`,
    "",
    "Targets are separate: any opponent pick in the target game, and any opponent ban in the target game. They are not next-action predictions because the normalized historical records do not retain full pick/ban order. Prior games from the target series are available only for later-game predictions; all other training series must have an earlier calendar date. Different series on the same calendar date are excluded from one another because event timestamps are unavailable.",
    "",
    picks,
    "",
    bans,
    "",
    "## Interpretation and limitations",
    "",
    "- Top-K hit rates and ranking metrics measure historical decision-set overlap, not coaching value or optimality. Bans and picks are not combined into one score.",
    "- The hierarchical model is compared with global frequency, opponent frequency, game-index frequency, a recent ten-series frequency, and a legacy count-threshold/raw-rate heuristic. All models receive the same legal candidates and information available at the prediction point.",
    "- Brier scores and calibration bins are descriptive only. The test period is small, and a per-candidate binary target has correlated observations within series; the top-1 interval resamples whole series with a fixed seed.",
    "- The dataset is C9-vs-opponent history, not every opponent's league-wide matches. No player or role identities are included in this evaluation.",
    "- Estimated rates are not calibrated forecasts. Win-impact comparisons are observational and cannot establish the causal value of a ban.",
    `- ${result.data.unknownDateSeriesExcluded} series without a parseable calendar date were excluded from chronological splitting.`,
    "",
  ].join("\n");
  writeFileSync(docsPath, doc);
  console.log(
    `Evaluated ${result.data.games} games from ${result.data.series} dated series; test split ${result.split.testSeries} series. Selected prior strength ${result.priorStrength}. Wrote aggregate results to ${dataPath} and ${docsPath}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});