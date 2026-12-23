import type { TendencyStat } from "@/lib/types";
import { confidenceFor, MIN_SAMPLE, SOLID_SAMPLE } from "./confidence";

const SHIFT_THRESHOLD = 0.15;
const LATER_GAMES = [3, 4, 5] as const;

interface Evidence {
  count: number;
  sampleSize: number;
  rate: number;
}

export interface TendencyShift {
  championId: string;
  game1: Evidence;
  later: Evidence;
  lowConfidence: boolean;
}

/** Builds sample-backed opponent pick rises from the per-game buckets already in a tendency pack. */
export function buildTendencyShifts(
  rows: TendencyStat[],
  limit = 2,
): TendencyShift[] {
  const shifts = rows.flatMap((row) => {
    const game1 = row.byGameIndex[1];
    if (!game1 || game1.sampleSize < MIN_SAMPLE) return [];

    const game1Confidence =
      game1.count === 0
        ? game1.sampleSize < SOLID_SAMPLE
          ? "low"
          : "solid"
        : confidenceFor(game1.count, game1.sampleSize);
    const later = LATER_GAMES.reduce(
      (total, gameIndex) => {
        const bucket = row.byGameIndex[gameIndex];
        if (!bucket) return total;
        return {
          count: total.count + bucket.count,
          sampleSize: total.sampleSize + bucket.sampleSize,
        };
      },
      { count: 0, sampleSize: 0 },
    );
    const laterConfidence = confidenceFor(later.count, later.sampleSize);
    if (game1Confidence === "hidden" || laterConfidence === "hidden") return [];

    const game1Rate = game1.count / game1.sampleSize;
    const laterRate = later.count / later.sampleSize;
    const rise = laterRate - game1Rate;
    if (rise < SHIFT_THRESHOLD) return [];

    return [
      {
        championId: row.championId,
        game1: { count: game1.count, sampleSize: game1.sampleSize, rate: game1Rate },
        later: { ...later, rate: laterRate },
        lowConfidence: game1Confidence !== "solid" || laterConfidence !== "solid",
        rise,
      },
    ];
  });

  return shifts
    .sort((a, b) => b.rise - a.rise || b.later.count - a.later.count)
    .slice(0, limit)
    .map((shift) => ({
      championId: shift.championId,
      game1: shift.game1,
      later: shift.later,
      lowConfidence: shift.lowConfidence,
    }));
}