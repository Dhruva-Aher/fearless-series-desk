import modelArtifact from "@/lib/data/phase1-ban-model.json";
import type { SeriesState } from "@/lib/types";

export interface LiveTendencyRow {
  championId: string;
  count: number;
  sampleSize: number;
}

export interface LivePhase1Prediction {
  championId: string;
  ensembleScore: number;
  logisticScore: number;
  sameSeriesBanned: boolean;
  oppBanRate: number | null;
  oppBanLabel: string | null;
}

export interface LivePhase1PredictionResult {
  predictions: LivePhase1Prediction[];
  method: string;
  benchmarkNote: string;
  featureScopeNote: string;
}

function sigmoid(z: number): number {
  if (z > 30) return 1;
  if (z < -30) return 0;
  return 1 / (1 + Math.exp(-z));
}

/**
 * Execute the exported 2025-trained logistic regression weights + ensemble formula
 * directly in the browser using ONLY live series state and the active opponent's
 * permitted public aggregate tendencies.
 *
 * Unavailable rolling meta windows (7d/14d/30d) are explicitly passed as 0 (never fabricated).
 */
export function predictPhase1BansLive(
  state: SeriesState,
  targetGameIndex: 1 | 2 | 3 | 4 | 5,
  opponentTendencies?: { topBans: LiveTendencyRow[]; topPicks: LiveTendencyRow[] },
  candidatePoolIds: readonly string[] = [],
  topK = 5,
): LivePhase1PredictionResult {
  const priorGames = state.games.filter((g) => g.gameIndex < targetGameIndex);
  const spent = new Set(priorGames.flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]));
  const sameSeriesBans = new Set(priorGames.flatMap((g) => g.priorityBans));

  const banMap = new Map<string, LiveTendencyRow>();
  for (const row of opponentTendencies?.topBans ?? []) banMap.set(row.championId, row);
  const pickMap = new Map<string, LiveTendencyRow>();
  for (const row of opponentTendencies?.topPicks ?? []) pickMap.set(row.championId, row);

  const universe = new Set<string>([
    ...candidatePoolIds,
    ...banMap.keys(),
    ...pickMap.keys(),
    ...sameSeriesBans,
  ]);
  const w = modelArtifact.weights;
  const predictions: LivePhase1Prediction[] = [];

  for (const champ of universe) {
    if (!champ || spent.has(champ)) continue;
    const banRow = banMap.get(champ);
    const pickRow = pickMap.get(champ);
    const oppBanC = banRow?.count ?? 0;
    const oppN = banRow?.sampleSize ?? 0;
    const oppRate = oppN > 0 ? oppBanC / (oppN + 4) : 0;
    const targetPickRate = pickRow && pickRow.sampleSize > 0 ? pickRow.count / (pickRow.sampleSize + 4) : 0;
    const sameFlag = sameSeriesBans.has(champ) ? 1 : 0;

    // Matches the exact 19-feature order exported in src/lib/data/phase1-ban-model.json.
    // Unavailable public features (7d/14d/30d global meta, side split, patch meta) are 0.
    const feats = [
      1, // bias
      sameFlag, // sameSeriesOppBanned
      sameFlag, // sameSeriesOppPhase1Banned (approximation when phase order unavailable)
      oppRate, // oppBanRate
      oppRate, // oppBanRateSameSide
      oppRate, // oppRecencyBanRate
      0, // meta7dRate (not public)
      0, // meta14dRate (not public)
      0, // meta30dRate (not public)
      0, // metaAllPriorRate (not public)
      0, // patchMetaRate (not public)
      targetPickRate, // targetPickRate
      targetPickRate, // targetRecencyPickRate
      0, // targetInTop3 (requires full team history)
      0, // targetInTop5 (requires full team history)
      0.5, // isBlue (neutral when side unfixed)
      (targetGameIndex - 1) / 4, // gameIndexNorm
      Math.log1p(oppBanC), // oppBanLogCount
      Math.log1p(pickRow?.count ?? 0), // targetPickLogCount
    ];

    let z = 0;
    for (let j = 0; j < w.length; j += 1) z += w[j] * feats[j];
    const logisticScore = sigmoid(z);
    const ensembleScore = Math.min(
      0.99,
      Math.max(0.001, 0.45 * logisticScore + 0.25 * (0.55 * oppRate) + 0.18 * (sameFlag * 0.5) + 0.12 * targetPickRate),
    );

    predictions.push({
      championId: champ,
      ensembleScore,
      logisticScore,
      sameSeriesBanned: sameFlag === 1,
      oppBanRate: banRow && banRow.sampleSize > 0 ? banRow.count / banRow.sampleSize : null,
      oppBanLabel: banRow ? `${banRow.count}/${banRow.sampleSize}` : null,
    });
  }

  predictions.sort((a, b) => b.ensembleScore - a.ensembleScore || a.championId.localeCompare(b.championId));

  return {
    predictions: predictions.slice(0, topK),
    method: modelArtifact.method,
    benchmarkNote: `2025-trained weights (offline 2026 G2–5 Top-5: ${(modelArtifact.benchmarkG25.ensembleTop5 * 100).toFixed(2)}% vs ${(modelArtifact.benchmarkG25.banSheetTop5 * 100).toFixed(2)}% ban sheet, +${(modelArtifact.benchmarkG25.pairedDiffMean * 100).toFixed(2)} pp).`,
    featureScopeNote: "Public browser mode uses live same-series bans + published opponent counts; rolling 7d/14d/30d league meta windows are unavailable publicly and set to 0.",
  };
}
