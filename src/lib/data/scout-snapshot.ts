import type { HistoricalDraft, TendencyPack } from "@/lib/types";
import { listPatches, computeTendencyPack } from "@/lib/tendencies/compute";
import { buildSelfScout, type SelfScout } from "@/lib/insights/selfScout";
import { buildWinImpact, type WinImpact } from "@/lib/insights/winImpact";
import {
  buildRecommendationDataset,
  recommendationEvidenceFromDataset,
  type RecommendationDataset,
  type RecommendationEvidence,
} from "@/lib/analytics/evidence";
import { DEFAULT_PRIOR_STRENGTH } from "@/lib/analytics/estimate";
import type { NestedBacktestResult, WalkForwardResult } from "@/lib/analytics/backtest";
import type { RecommendationModelConfig } from "@/lib/analytics/models";

export interface BacktestSummaryArtifact {
  generatedAt: string;
  source: string;
  result: WalkForwardResult;
  nested: NestedBacktestResult;
}

export interface ScoutSummary {
  pack: TendencyPack;
  winImpact: WinImpact;
  selfScout: SelfScout;
  recommendationPriorStrength: number;
}

export interface ScoutSnapshot {
  snapshotDate: string;
  totalGames: number;
  opponentCount: number;
  scope: string;
  championNames: Record<string, string>;
  opponents: Record<string, Record<string, ScoutSummary>>;
  recommendationDataset: RecommendationDataset;
  recommendationPriorStrength: number;
  recommendationModelConfig: RecommendationModelConfig;
}

export interface ScoutSnapshotApiPayload {
  source: "aggregate-snapshot";
  opponentId: string;
  snapshotDate: string;
  provenance: string;
  scope: string;
  championNames: Record<string, string>;
  summaries: Record<string, ScoutSummary>;
  recommendationEvidence: RecommendationEvidence;
  recommendationPriorStrength: number;
  recommendationModelConfig: RecommendationModelConfig;
  playerIntelligence?: import("@/lib/insights/players").PlayerIntelligence;
  playerIntelligencePending?: boolean;
  backtestSummary?: BacktestSummaryArtifact;
}

export function buildOpponentScoutSummaries(
  opponentId: string,
  drafts: HistoricalDraft[],
  recommendationPriorStrength = DEFAULT_PRIOR_STRENGTH,
): Record<string, ScoutSummary> {
  const opponentDrafts = drafts.filter((draft) => draft.opponentId === opponentId);
  const patches = ["all", ...listPatches(opponentId, opponentDrafts)];

  return Object.fromEntries(
    patches.map((patch) => {
      const scopedDrafts =
        patch === "all"
          ? opponentDrafts
          : opponentDrafts.filter((draft) => draft.patch === patch);
      return [
        patch,
        {
          pack: computeTendencyPack(opponentId, patch, opponentDrafts),
          winImpact: buildWinImpact(scopedDrafts),
          selfScout: buildSelfScout(opponentId, patch, scopedDrafts),
          recommendationPriorStrength,
        },
      ];
    }),
  );
}

export function buildScoutSnapshot(
  datasets: Array<{ opponentId: string; drafts: HistoricalDraft[] }>,
  championNames: Record<string, string>,
  snapshotDate: string,
  recommendationPriorStrength = DEFAULT_PRIOR_STRENGTH,
  recommendationModelConfig: RecommendationModelConfig = {
    method: "nested-chronological-top3-v1",
    pickModel: "opponent-raw",
    banModel: "opponent-raw",
    selectionMetric: "top3-hit-then-mrr-then-simplest",
    selectedFromSeries: 0,
    trainedThrough: "",
  },
): ScoutSnapshot {
  const allDrafts = datasets.flatMap((dataset) => dataset.drafts);
  const opponents = Object.fromEntries(
    datasets.map(({ opponentId }) => [
      opponentId,
      buildOpponentScoutSummaries(opponentId, allDrafts, recommendationPriorStrength),
    ]),
  );
  const recommendationDataset = buildRecommendationDataset(
    allDrafts,
    datasets.map((dataset) => dataset.opponentId),
  );
  const totalGames = datasets.reduce((total, dataset) => total + dataset.drafts.length, 0);
  const opponentCount = Object.keys(opponents).length;
  return {
    snapshotDate,
    totalGames,
    opponentCount,
    scope: `Official GRID C9 games against ${opponentCount} tracked opponents (${totalGames} games); matchup-specific, not the full league-wide dataset.`,
    championNames,
    opponents,
    recommendationDataset,
    recommendationPriorStrength,
    recommendationModelConfig,
  };
}

export function scoutSnapshotApiPayload(
  snapshot: ScoutSnapshot,
  opponentId: string,
  backtestSummary?: BacktestSummaryArtifact,
): ScoutSnapshotApiPayload | null {
  const summaries = snapshot.opponents[opponentId];
  const recommendationEvidence = snapshot.recommendationDataset
    ? recommendationEvidenceFromDataset(snapshot.recommendationDataset, opponentId)
    : null;
  if (!summaries || !recommendationEvidence) return null;

  return {
    source: "aggregate-snapshot",
    opponentId,
    snapshotDate: snapshot.snapshotDate,
    provenance: `Official GRID aggregate snapshot · ${snapshot.snapshotDate} · ${snapshot.totalGames} C9 games across ${snapshot.opponentCount} opponents; this view is C9 vs ${opponentId}.`,
    scope: snapshot.scope,
    championNames: snapshot.championNames,
    summaries,
    recommendationEvidence,
    recommendationPriorStrength: snapshot.recommendationPriorStrength,
    recommendationModelConfig: snapshot.recommendationModelConfig,
    backtestSummary,
  };
}

export function emptyScoutSummary(
  opponentId: string,
  patchFilter: string | "all",
): ScoutSummary {
  return {
    pack: {
      opponentId,
      patchFilter,
      matchCount: 0,
      dateRange: { from: "", to: "" },
      topBans: [],
      topPicks: [],
      blindPriorities: [],
      answersAfterBan: [],
      gameIndexShiftNotes: [],
    },
    winImpact: { rows: [], hidden: 0, draftCount: 0 },
    selfScout: {
      draftCount: 0,
      lowConfidence: false,
      game1Count: 0,
      laterCount: 0,
      bans: [],
      picks: [],
      earlyPicks: [],
      shifts: null,
    },
    recommendationPriorStrength: DEFAULT_PRIOR_STRENGTH,
  };
}