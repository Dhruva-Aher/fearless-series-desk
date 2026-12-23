import { computeTendencyPack } from "@/lib/tendencies/compute";
import type { HistoricalDraft, TendencyStat } from "@/lib/types";
import { confidenceFor, MIN_COUNT, MIN_SAMPLE, SOLID_SAMPLE } from "./confidence";

/** Same rise that compute.ts calls a Fearless shift. */
const SHIFT_THRESHOLD = 0.15;
const ROW_LIMIT = 5;

export interface PickShift {
  championId: string;
  game1: { count: number; sampleSize: number };
  later: { count: number; sampleSize: number };
  lowConfidence: boolean;
}

export interface SelfScout {
  draftCount: number;
  lowConfidence: boolean;
  game1Count: number;
  laterCount: number;
  bans: TendencyStat[];
  picks: TendencyStat[];
  earlyPicks: TendencyStat[];
  /** null when there are too few Game 1 or Game 3+ drafts to compare. */
  shifts: PickShift[] | null;
}

/** Cloud9's own patterns, from its drafts against one opponent. */
export function buildSelfScout(
  opponentId: string,
  patchFilter: string | "all",
  drafts: HistoricalDraft[],
): SelfScout {
  const pack = computeTendencyPack(opponentId, patchFilter, drafts, "us");
  const scoped = drafts.filter(
    (d) => d.opponentId === opponentId && (patchFilter === "all" || d.patch === patchFilter),
  );
  const game1 = scoped.filter((d) => d.seriesGameIndex === 1);
  const later = scoped.filter((d) => d.seriesGameIndex >= 3);

  const recurring = (rows: TendencyStat[]) =>
    pack.matchCount < MIN_SAMPLE
      ? []
      : rows.filter((r) => r.count >= MIN_COUNT).slice(0, ROW_LIMIT);

  let shifts: PickShift[] | null = null;
  if (game1.length >= MIN_SAMPLE && later.length >= MIN_SAMPLE) {
    shifts = computeTendencyPack(opponentId, patchFilter, later, "us")
      .topPicks.filter((r) => r.count >= MIN_COUNT)
      .map((r) => ({
        championId: r.championId,
        game1: {
          count: game1.filter((d) => d.ourPicks.includes(r.championId)).length,
          sampleSize: game1.length,
        },
        later: { count: r.count, sampleSize: r.sampleSize },
        lowConfidence:
          game1.length < SOLID_SAMPLE || confidenceFor(r.count, r.sampleSize) !== "solid",
      }))
      .filter(
        (s) =>
          s.later.count / s.later.sampleSize - s.game1.count / s.game1.sampleSize >=
          SHIFT_THRESHOLD,
      )
      .slice(0, ROW_LIMIT);
  }

  return {
    draftCount: pack.matchCount,
    lowConfidence: pack.matchCount < SOLID_SAMPLE,
    game1Count: game1.length,
    laterCount: later.length,
    bans: recurring(pack.topBans),
    picks: recurring(pack.topPicks),
    earlyPicks: recurring(pack.blindPriorities),
    shifts,
  };
}
