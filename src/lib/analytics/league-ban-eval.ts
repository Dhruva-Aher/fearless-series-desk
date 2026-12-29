import type { CorpusGame } from "@/lib/grid/corpus";

export interface RankHit {
  decisions: number;
  bansCovered: number;
  banSlots: number;
  top1InBanSet: number;
}

export interface LeagueBanEvalResult {
  method: string;
  games: number;
  series: number;
  seriesSpanningMultipleDates: number;
  warmupSeries: number;
  warmupEnd: string;
  excluded: {
    unknownDateGames: number;
    invalidDateGames: number;
    sameDayAsWarmupCutoff: number;
    incompleteBanSets: number;
    inconsistentSeriesDateGames: number;
  };
  evaluation: {
    global: ReturnType<typeof rate>;
    team: ReturnType<typeof rate>;
    recentTeam: ReturnType<typeof rate>;
  };
  seriesBootstrap95: {
    samples: number;
    seed: number;
    global: { low: number; high: number };
    team: { low: number; high: number };
    recentTeam: { low: number; high: number };
  } | null;
  decisions: number;
}

function empty(): RankHit {
  return { decisions: 0, bansCovered: 0, banSlots: 0, top1InBanSet: 0 };
}

function rankBans(counts: Map<string, number>): string[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([championId]) => championId);
}

function add(counts: Map<string, number>, ids: readonly string[]) {
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
}

function score(hit: RankHit, predicted: string[], actual: string[]) {
  hit.decisions += 1;
  hit.banSlots += actual.length;
  hit.bansCovered += actual.filter((id) => predicted.includes(id)).length;
  if (predicted[0] && actual.includes(predicted[0])) hit.top1InBanSet += 1;
}

function seriesBootstrap(
  seriesHits: Map<string, { covered: number; slots: number }>,
  seed = 20261229,
  samples = 800,
) {
  const rows = [...seriesHits.values()].filter((row) => row.slots > 0);
  if (rows.length < 8) return null;
  let state = seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const rates: number[] = [];
  for (let sample = 0; sample < samples; sample += 1) {
    let covered = 0;
    let slots = 0;
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[Math.floor(next() * rows.length)];
      covered += row.covered;
      slots += row.slots;
    }
    rates.push(slots === 0 ? 0 : covered / slots);
  }
  rates.sort((a, b) => a - b);
  return {
    low: rates[Math.floor(0.025 * (rates.length - 1))],
    high: rates[Math.floor(0.975 * (rates.length - 1))],
  };
}

export function rate(hit: RankHit) {
  return {
    decisions: hit.decisions,
    banCoverage: hit.banSlots === 0 ? null : hit.bansCovered / hit.banSlots,
    top1InBanSet: hit.decisions === 0 ? null : hit.top1InBanSet / hit.decisions,
  };
}

/**
 * Strict UTC YYYY-MM-DD calendar date validation without JavaScript Date rollover.
 * Rejects impossible dates such as 2025-02-31, 2025-02-29, 2025-13-01, 2025-00-15, and 2025-04-31.
 */
export function isValidCalendarDate(date: string | undefined): date is string {
  if (!date) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

function compareGames(a: CorpusGame, b: CorpusGame): number {
  return a.date.localeCompare(b.date) || a.seriesKey.localeCompare(b.seriesKey) || a.gameIndex - b.gameIndex;
}

interface SeriesEntry {
  seriesKey: string;
  startDate: string;
  endDate: string;
  games: CorpusGame[];
}

/**
 * Walk-forward ban-set coverage with strict calendar validation and a
 * series-closed chronological training boundary.
 *
 * Policy:
 * - Only games with valid calendar dates (YYYY-MM-DD) participate.
 * - For each series S, startDate(S) = min valid game date, endDate(S) = max valid game date.
 * - A training series T is eligible to train the ranker scoring evaluated series S
 *   if and only if endDate(T) < startDate(S).
 * - Therefore:
 *   * A series never trains on itself (including series that cross midnight UTC).
 *   * Different series sharing a calendar date cannot leak into each other.
 *   * Overlapping multi-day series enter training only after fully concluding.
 * - Ordering is canonical by (startDate, endDate, seriesKey) and (date, gameIndex),
 *   making results invariant to input order.
 */
export function evaluateLeagueBanCoverage(games: readonly CorpusGame[]): LeagueBanEvalResult {
  const unknownDateGames = games.filter((game) => !game.date || game.date === "unknown").length;
  const invalidDateGames = games.filter((game) => Boolean(game.date && game.date !== "unknown" && !isValidCalendarDate(game.date))).length;

  const dated = games.filter((game) => isValidCalendarDate(game.date)).slice().sort(compareGames);

  // Track series that contain both valid and invalid/unknown dates for transparency.
  const seriesWithInvalid = new Set(
    games
      .filter((game) => !isValidCalendarDate(game.date))
      .map((game) => game.seriesKey),
  );
  const inconsistentSeriesDateGames = dated.filter((game) => seriesWithInvalid.has(game.seriesKey)).length;

  const bySeries = new Map<string, SeriesEntry>();
  for (const game of dated) {
    const existing = bySeries.get(game.seriesKey);
    if (!existing) {
      bySeries.set(game.seriesKey, {
        seriesKey: game.seriesKey,
        startDate: game.date,
        endDate: game.date,
        games: [game],
      });
    } else {
      if (game.date < existing.startDate) existing.startDate = game.date;
      if (game.date > existing.endDate) existing.endDate = game.date;
      existing.games.push(game);
    }
  }

  const seriesList = [...bySeries.values()].sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate)
      || a.endDate.localeCompare(b.endDate)
      || a.seriesKey.localeCompare(b.seriesKey),
  );
  const seriesSpanningMultipleDates = seriesList.filter((entry) => entry.startDate !== entry.endDate).length;

  const warmup = Math.floor(seriesList.length * 0.4);
  const warmupEnd = seriesList[warmup - 1]?.startDate ?? "";
  const sameDayAsWarmupCutoff = warmupEnd
    ? seriesList
      .filter((entry) => entry.startDate === warmupEnd)
      .reduce((total, entry) => total + entry.games.length, 0)
    : 0;

  // Pending pool of series ordered by endDate ascending so we admit each series T
  // into training only once endDate(T) < evaluatedSeries.startDate.
  const pendingByEnd = [...seriesList].sort(
    (a, b) =>
      a.endDate.localeCompare(b.endDate)
      || a.startDate.localeCompare(b.startDate)
      || a.seriesKey.localeCompare(b.seriesKey),
  );
  let pendingCursor = 0;

  const global = empty();
  const team = empty();
  const recent = empty();
  const globalCounts = new Map<string, number>();
  const teamCounts = new Map<string, Map<string, number>>();
  const teamRecent = new Map<string, string[][]>();
  const seriesGlobal = new Map<string, { covered: number; slots: number }>();
  const seriesTeam = new Map<string, { covered: number; slots: number }>();
  const seriesRecent = new Map<string, { covered: number; slots: number }>();
  let incompleteBanSets = 0;

  const admitSeries = (entry: SeriesEntry) => {
    const orderedGames = entry.games.slice().sort(compareGames);
    for (const game of orderedGames) {
      for (const side of game.teams) {
        if (side.bans.length !== 5) continue;
        add(globalCounts, side.bans);
        const counts = teamCounts.get(side.teamName) ?? new Map<string, number>();
        add(counts, side.bans);
        teamCounts.set(side.teamName, counts);
        const history = teamRecent.get(side.teamName) ?? [];
        history.push(side.bans);
        teamRecent.set(side.teamName, history);
      }
    }
  };

  for (const entry of seriesList) {
    if (!warmupEnd || entry.startDate <= warmupEnd) continue;

    while (pendingCursor < pendingByEnd.length && pendingByEnd[pendingCursor].endDate < entry.startDate) {
      admitSeries(pendingByEnd[pendingCursor]);
      pendingCursor += 1;
    }

    const orderedGames = entry.games.slice().sort(compareGames);
    for (const game of orderedGames) {
      for (const side of game.teams) {
        if (side.bans.length !== 5) {
          incompleteBanSets += 1;
          continue;
        }
        const globalPredicted = rankBans(globalCounts);
        const teamPredicted = rankBans(teamCounts.get(side.teamName) ?? new Map());
        const recentBans = (teamRecent.get(side.teamName) ?? []).slice(-15).flat();
        const recentCounts = new Map<string, number>();
        add(recentCounts, recentBans);
        const recentPredicted = rankBans(recentCounts);
        score(global, globalPredicted, side.bans);
        score(team, teamPredicted, side.bans);
        score(recent, recentPredicted, side.bans);
        const addSeries = (bucket: Map<string, { covered: number; slots: number }>, predicted: string[]) => {
          const current = bucket.get(game.seriesKey) ?? { covered: 0, slots: 0 };
          current.covered += side.bans.filter((id) => predicted.includes(id)).length;
          current.slots += side.bans.length;
          bucket.set(game.seriesKey, current);
        };
        addSeries(seriesGlobal, globalPredicted);
        addSeries(seriesTeam, teamPredicted);
        addSeries(seriesRecent, recentPredicted);
      }
    }
  }

  return {
    method: "local-league-ban-set-walk-forward-v3-series-closed",
    games: dated.length,
    series: seriesList.length,
    seriesSpanningMultipleDates,
    warmupSeries: warmup,
    warmupEnd,
    excluded: {
      unknownDateGames,
      invalidDateGames,
      sameDayAsWarmupCutoff,
      incompleteBanSets,
      inconsistentSeriesDateGames,
    },
    evaluation: {
      global: rate(global),
      team: rate(team),
      recentTeam: rate(recent),
    },
    seriesBootstrap95: (() => {
      const globalInterval = seriesBootstrap(seriesGlobal);
      const teamInterval = seriesBootstrap(seriesTeam);
      const recentInterval = seriesBootstrap(seriesRecent);
      if (!globalInterval || !teamInterval || !recentInterval) return null;
      return {
        samples: 800,
        seed: 20261229,
        global: globalInterval,
        team: teamInterval,
        recentTeam: recentInterval,
      };
    })(),
    decisions: global.decisions,
  };
}
