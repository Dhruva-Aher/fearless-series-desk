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
  status: "ready" | "insufficient-evidence";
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

  // Check for live (unspent) evidence BEFORE scoring so spent-only history never
  // falls back to arbitrary alphabetical tie-breaks.
  const hasLiveEvidence =
    [...banMap.keys()].some((id) => !spent.has(id))
    || [...sameSeriesBans].some((id) => !spent.has(id));
  if (!hasLiveEvidence) {
    return {
      status: "insufficient-evidence",
      predictions: [],
      method: modelArtifact.method,
      benchmarkNote: "No unspent opponent ban evidence available (never emits unsupported alphabetical rankings).",
      featureScopeNote: "Public browser approximation using live same-series bans + published opponent ban counts; offline 2025→2026 benchmark (63.54% G2–5) uses additional rolling meta and target-team history.",
    };
  }

  const universe = new Set<string>([
    ...candidatePoolIds,
    ...banMap.keys(),
    ...sameSeriesBans,
  ]);
  const w = modelArtifact.weights;
  const predictions: LivePhase1Prediction[] = [];

  for (const champ of universe) {
    if (!champ || spent.has(champ)) continue;
    const banRow = banMap.get(champ);
    const oppBanC = banRow?.count ?? 0;
    const oppN = banRow?.sampleSize ?? 0;
    const oppRate = oppN > 0 ? oppBanC / (oppN + 4) : 0;
    const sameFlag = sameSeriesBans.has(champ) ? 1 : 0;

    // Matches the exact 19-feature order exported in src/lib/data/phase1-ban-model.json.
    // IMPORTANT: opponentTendencies.topPicks belong to the OPPONENT (not the target team facing bans),
    // so target-team familiarity features are strictly 0 here (never misattributed).
    // Unavailable public features (7d/14d/30d global meta, side split, patch meta) are also 0.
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
      0, // targetPickRate (not public; never substitute opponent topPicks)
      0, // targetRecencyPickRate (not public)
      0, // targetInTop3 (not public)
      0, // targetInTop5 (not public)
      0.5, // isBlue (neutral when side unfixed)
      (targetGameIndex - 1) / 4, // gameIndexNorm
      Math.log1p(oppBanC), // oppBanLogCount
      0, // targetPickLogCount (not public)
    ];

    let z = 0;
    for (let j = 0; j < w.length; j += 1) z += w[j] * feats[j];
    const logisticScore = sigmoid(z);
    const ensembleScore = Math.min(
      0.99,
      Math.max(0.001, 0.45 * logisticScore + 0.25 * (0.55 * oppRate) + 0.18 * (sameFlag * 0.5)),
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
    status: "ready",
    predictions: predictions.slice(0, topK),
    method: modelArtifact.method,
    benchmarkNote: "Public browser approximation of the 2025-trained weights (offline 2026 G2–5 63.54% benchmark uses full meta & target-team features not public here).",
    featureScopeNote: "Uses live same-series bans + published opponent ban counts only. Rolling 7d/14d/30d meta windows, side splits, and target-team pick familiarity are set to 0.",
  };
}
