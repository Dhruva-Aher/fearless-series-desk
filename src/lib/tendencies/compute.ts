import { championName } from "@/lib/data/champions";
import { HISTORICAL_DRAFTS } from "@/lib/data/drafts";
import type {
  HistoricalDraft,
  TendencyPack,
  TendencyStat,
} from "@/lib/types";

function rate(count: number, sampleSize: number): number {
  if (sampleSize <= 0) return 0;
  return count / sampleSize;
}

function buildStat(
  championId: string,
  drafts: HistoricalDraft[],
  pick: (d: HistoricalDraft) => string[],
): TendencyStat {
  const sampleSize = drafts.length;
  let count = 0;
  const byGameIndex: TendencyStat["byGameIndex"] = {};

  for (const d of drafts) {
    const hit = pick(d).includes(championId);
    if (hit) count += 1;

    const bucket = byGameIndex[d.seriesGameIndex] ?? {
      count: 0,
      sampleSize: 0,
      rate: 0,
    };
    bucket.sampleSize += 1;
    if (hit) bucket.count += 1;
    bucket.rate = rate(bucket.count, bucket.sampleSize);
    byGameIndex[d.seriesGameIndex] = bucket;
  }

  return {
    championId,
    count,
    sampleSize,
    rate: rate(count, sampleSize),
    byGameIndex,
  };
}

function topFrom(
  drafts: HistoricalDraft[],
  pick: (d: HistoricalDraft) => string[],
  limit: number,
): TendencyStat[] {
  const ids = new Set<string>();
  for (const d of drafts) {
    for (const id of pick(d)) ids.add(id);
  }
  return Array.from(ids)
    .map((id) => buildStat(id, drafts, pick))
    .sort((a, b) => b.rate - a.rate || b.count - a.count)
    .slice(0, limit);
}

/**
 * When we ban one of their priority picks, what do they actually play?
 * sampleSize = drafts where that champion was on our ban list.
 */
function answerTransitions(drafts: HistoricalDraft[]) {
  const priorityIds = topFrom(drafts, (d) => d.opponentPicks, 8).map(
    (s) => s.championId,
  );
  const rows: Array<{
    bannedChampionId: string;
    answerChampionId: string;
    count: number;
    sampleSize: number;
    rate: number;
  }> = [];

  for (const bannedChampionId of priorityIds) {
    const bannedDrafts = drafts.filter((d) =>
      d.ourBans.includes(bannedChampionId),
    );
    if (bannedDrafts.length < 2) continue;

    const answers = topFrom(bannedDrafts, (d) => d.opponentPicks, 3).filter(
      (s) => s.championId !== bannedChampionId && s.count >= 2,
    );
    for (const answer of answers) {
      rows.push({
        bannedChampionId,
        answerChampionId: answer.championId,
        count: answer.count,
        sampleSize: bannedDrafts.length,
        rate: rate(answer.count, bannedDrafts.length),
      });
    }
  }

  return rows
    .sort(
      (a, b) =>
        b.sampleSize - a.sampleSize || b.rate - a.rate || b.count - a.count,
    )
    .slice(0, 8);
}

function gameIndexShiftNotes(drafts: HistoricalDraft[]): string[] {
  const notes: string[] = [];
  const g1 = drafts.filter((d) => d.seriesGameIndex === 1);
  const later = drafts.filter((d) => d.seriesGameIndex >= 3);

  if (g1.length === 0 || later.length === 0) {
    notes.push(
      "Not enough Fearless G3+ samples yet to compare later-game draft shifts.",
    );
    return notes;
  }

  const g1Picks = topFrom(g1, (d) => d.opponentPicks, 8);
  const laterPicks = topFrom(later, (d) => d.opponentPicks, 8);

  const g1Top = g1Picks[0];
  if (g1Top) {
    notes.push(
      `G1 priority: ${championName(g1Top.championId)} appears in ${(g1Top.rate * 100).toFixed(0)}% of Game 1 drafts (n=${g1Top.sampleSize}).`,
    );
  }

  for (const stat of laterPicks.slice(0, 2)) {
    const g1Rate = g1Picks.find((s) => s.championId === stat.championId)?.rate ?? 0;
    if (stat.rate - g1Rate >= 0.15) {
      notes.push(
        `Fearless shift: ${championName(stat.championId)} rises in G3+ to ${(stat.rate * 100).toFixed(0)}% (n=${stat.sampleSize}) vs ${(g1Rate * 100).toFixed(0)}% in G1.`,
      );
    }
  }

  if (notes.length === 1) {
    notes.push(
      `G3+ pool pressure: later games favor ${laterPicks
        .slice(0, 3)
        .map((s) => championName(s.championId))
        .join(", ")} when early priorities are spent.`,
    );
  }

  return notes;
}

export function computeTendencyPack(
  opponentId: string,
  patchFilter: string | "all" = "all",
  source: HistoricalDraft[] = HISTORICAL_DRAFTS,
): TendencyPack {
  let drafts = source.filter((d) => d.opponentId === opponentId);
  if (patchFilter !== "all") {
    drafts = drafts.filter((d) => d.patch === patchFilter);
  }

  const dates = drafts.map((d) => d.date).sort();
  const topBans = topFrom(drafts, (d) => d.opponentBans, 8);
  // Blind priority heuristic: first two opponent picks as "priority / blind-capable"
  const blindPriorities = topFrom(
    drafts,
    (d) => d.opponentPicks.slice(0, 2),
    6,
  );

  return {
    opponentId,
    patchFilter,
    matchCount: drafts.length,
    dateRange: {
      from: dates[0] ?? "",
      to: dates[dates.length - 1] ?? "",
    },
    topBans,
    topPicks: topFrom(drafts, (d) => d.opponentPicks, 8),
    blindPriorities,
    answersAfterBan: answerTransitions(drafts),
    gameIndexShiftNotes: gameIndexShiftNotes(drafts),
  };
}

export function listPatches(
  opponentId: string,
  source: HistoricalDraft[] = HISTORICAL_DRAFTS,
): string[] {
  const set = new Set(
    source.filter((d) => d.opponentId === opponentId).map((d) => d.patch),
  );
  return Array.from(set).sort().reverse();
}
