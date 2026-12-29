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
  warmupSeries: number;
  warmupEnd: string;
  excluded: {
    unknownDateGames: number;
    invalidDateGames: number;
    sameDayAsWarmupCutoff: number;
    incompleteBanSets: number;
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

function validDate(date: string | undefined): boolean {
  return Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date));
}

function compareGames(a: CorpusGame, b: CorpusGame): number {
  return a.date.localeCompare(b.date) || a.seriesKey.localeCompare(b.seriesKey) || a.gameIndex - b.gameIndex;
}

/**
 * Walk-forward ban-set coverage with a frozen history for each calendar date.
 * Every evaluated observation sees only strictly earlier dates. Same-series and
 * same-day games cannot train the ranker that scores them.
 */
export function evaluateLeagueBanCoverage(games: readonly CorpusGame[]): LeagueBanEvalResult {
  const unknownDateGames = games.filter((game) => !game.date || game.date === "unknown").length;
  const invalidDateGames = games.filter((game) => game.date && game.date !== "unknown" && !validDate(game.date)).length;
  const dated = games.filter((game) => validDate(game.date)).slice().sort(compareGames);
  const seriesDates = [...new Map(dated.map((game) => [game.seriesKey, game.date])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  const warmup = Math.floor(seriesDates.length * 0.4);
  const warmupEnd = seriesDates[warmup - 1]?.[1] ?? "";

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
  const sameDayAsWarmupCutoff = warmupEnd
    ? dated.filter((game) => game.date === warmupEnd).length
    : 0;

  const byDate = new Map<string, CorpusGame[]>();
  for (const game of dated) {
    const list = byDate.get(game.date) ?? [];
    list.push(game);
    byDate.set(game.date, list);
  }

  for (const date of [...byDate.keys()].sort((a, b) => a.localeCompare(b))) {
    const dayGames = (byDate.get(date) ?? []).slice().sort(compareGames);
    const evaluating = Boolean(warmupEnd) && date > warmupEnd;

    if (evaluating) {
      for (const game of dayGames) {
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

    for (const game of dayGames) {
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
  }

  return {
    method: "local-league-ban-set-walk-forward-v2-date-frozen",
    games: dated.length,
    series: seriesDates.length,
    warmupSeries: warmup,
    warmupEnd,
    excluded: {
      unknownDateGames,
      invalidDateGames,
      sameDayAsWarmupCutoff,
      incompleteBanSets,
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
