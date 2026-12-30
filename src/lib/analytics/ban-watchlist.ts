import type { SeriesState } from "@/lib/types";

export interface BanTendencyRow {
  championId: string;
  count: number;
  sampleSize: number;
}

export interface BanWatchEntry {
  championId: string;
  /** Times the opponent banned this champion in earlier games of this series. */
  seriesBans: number;
  /** Published historical ban label such as "5/24", or null. */
  historyLabel: string | null;
  /** Heuristic weight used by the exposure score. Not a calibrated probability. */
  weight: number;
}

export interface BanWatchlist {
  status: "ready" | "insufficient-evidence";
  entries: BanWatchEntry[];
}

/**
 * Share of same-series bans that the opponent repeated in phase one of a later
 * game, measured on 2025 series only (2458/8509). See
 * scripts/evaluate-ban-watchlist.ts.
 */
export const SERIES_REPEAT_BAN_RATE = 0.29;

/**
 * Champions worth watching in the opponent's next bans: same-series observed
 * bans first (most repeated, then most recent), then published ban counts.
 * Only supported champions are listed, so the result can be shorter than
 * `topK`. `priorityBans` are our own plan and are never read as evidence.
 */
export function opponentBanWatchlist(
  state: SeriesState,
  targetGameIndex: 1 | 2 | 3 | 4 | 5,
  tendencies?: { topBans: readonly BanTendencyRow[] },
  topK = 5,
): BanWatchlist {
  const earlier = state.games.filter((g) => g.gameIndex < targetGameIndex);
  const target = state.games.find((g) => g.gameIndex === targetGameIndex);
  const unavailable = new Set([
    ...earlier.flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]),
    ...(target
      ? [...target.plannedPicks, ...target.opponentPicks, ...target.priorityBans, ...(target.opponentBans ?? [])]
      : []),
  ]);

  const series = new Map<string, { count: number; lastGame: number }>();
  for (const game of earlier) {
    for (const id of new Set(game.opponentBans ?? [])) {
      const seen = series.get(id);
      series.set(id, {
        count: (seen?.count ?? 0) + 1,
        lastGame: Math.max(seen?.lastGame ?? 0, game.gameIndex),
      });
    }
  }
  const history = new Map(
    (tendencies?.topBans ?? [])
      .filter((row) => row.count > 0 && row.sampleSize > 0)
      .map((row) => [row.championId, row]),
  );
  const rate = (id: string) => {
    const row = history.get(id);
    return row ? row.count / row.sampleSize : 0;
  };

  const entries = [...new Set([...series.keys(), ...history.keys()])]
    .filter((id) => id && !unavailable.has(id))
    .sort((a, b) =>
      (series.get(b)?.count ?? 0) - (series.get(a)?.count ?? 0)
      || (series.get(b)?.lastGame ?? 0) - (series.get(a)?.lastGame ?? 0)
      || rate(b) - rate(a)
      || a.localeCompare(b))
    .slice(0, topK)
    .map((championId) => {
      const row = history.get(championId);
      const seriesBans = series.get(championId)?.count ?? 0;
      return {
        championId,
        seriesBans,
        historyLabel: row ? `${row.count}/${row.sampleSize}` : null,
        weight: Math.max(rate(championId), seriesBans > 0 ? SERIES_REPEAT_BAN_RATE : 0),
      };
    });

  return { status: entries.length > 0 ? "ready" : "insufficient-evidence", entries };
}
