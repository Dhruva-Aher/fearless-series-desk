import { championName } from "@/lib/data/champions";
import { poolDepthForChampion } from "@/lib/data/c9-pool";
import type { HistoricalDraft } from "@/lib/types";

export interface HowToWinInsight {
  id: string;
  title: string;
  detail: string;
  count: number;
  sampleSize: number;
}

function rate(count: number, sampleSize: number): number {
  if (sampleSize <= 0) return 0;
  return count / sampleSize;
}

function pct(count: number, sampleSize: number): string {
  return `${Math.round(rate(count, sampleSize) * 100)}%`;
}

export function computeHowToWin(drafts: HistoricalDraft[]): HowToWinInsight[] {
  const insights: HowToWinInsight[] = [];
  if (drafts.length === 0) return insights;

  const g1 = drafts.filter((d) => d.seriesGameIndex === 1);
  const pool = g1.length > 0 ? g1 : drafts;

  const pickCounts = new Map<string, number>();
  for (const d of pool) {
    for (const id of d.opponentPicks) {
      pickCounts.set(id, (pickCounts.get(id) ?? 0) + 1);
    }
  }
  const top = [...pickCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) {
    const [championId, count] = top;
    const withChamp = pool.filter((d) => d.opponentPicks.includes(championId));
    const withoutChamp = pool.filter((d) => !d.opponentPicks.includes(championId));
    const c9WinsWith = withChamp.filter((d) => d.result === "win").length;
    const c9WinsWithout = withoutChamp.filter((d) => d.result === "win").length;
    const outcomeComparison = withoutChamp.length > 0
      ? `C9 won ${c9WinsWith}/${withChamp.length} games when the opponent had it and ${c9WinsWithout}/${withoutChamp.length} without it.`
      : `C9 won ${c9WinsWith}/${withChamp.length} games when the opponent had it; there are no games without it in this sample for comparison.`;
    insights.push({
      id: "g1-priority",
      title: `G1 trend: they favor ${championName(championId)}`,
      detail: `${championName(championId)} appears in ${pct(count, pool.length)} of Game 1 drafts (n=${pool.length}). ${outcomeComparison} This is an observational association and does not establish that banning it improves outcomes.`,
      count,
      sampleSize: pool.length,
    });

    const banned = drafts.filter((d) => d.ourBans.includes(championId));
    if (banned.length >= 2) {
      const answers = new Map<string, number>();
      for (const d of banned) {
        for (const id of d.opponentPicks) {
          if (id !== championId) answers.set(id, (answers.get(id) ?? 0) + 1);
        }
      }
      const answer = [...answers.entries()].sort((a, b) => b[1] - a[1])[0];
      if (answer) {
        insights.push({
          id: "ban-answer",
          title: `In C9-ban drafts, opponent picked ${championName(answer[0])}`,
          detail: `In ${answer[1]}/${banned.length} historical drafts where C9 banned ${championName(championId)}, the opponent also picked ${championName(answer[0])} in the same game. This is a conditional co-occurrence, not an ordered or guaranteed response.`,
          count: answer[1],
          sampleSize: banned.length,
        });
      }
    }
  }

  const later = drafts.filter((d) => d.seriesGameIndex >= 3);
  if (later.length > 0) {
    const laterCounts = new Map<string, number>();
    for (const d of later) {
      for (const id of d.opponentPicks) {
        laterCounts.set(id, (laterCounts.get(id) ?? 0) + 1);
      }
    }
    const laterTop = [...laterCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (laterTop) {
      insights.push({
        id: "fearless-later",
        title: `Fearless G3+: they lean ${championName(laterTop[0])}`,
        detail: `${championName(laterTop[0])} appears in ${laterTop[1]}/${later.length} later-series drafts after early priorities are spent.`,
        count: laterTop[1],
        sampleSize: later.length,
      });
    }
  }

  const c9Picks = new Map<string, number>();
  for (const d of drafts) {
    for (const id of d.ourPicks) {
      c9Picks.set(id, (c9Picks.get(id) ?? 0) + 1);
    }
  }
  const playable = [...c9Picks.entries()]
    .filter(([id]) => poolDepthForChampion(id).level === "main")
    .sort((a, b) => b[1] - a[1])[0];
  if (playable) {
    insights.push({
      id: "c9-comfort",
      title: `C9 comfort look: ${championName(playable[0])}`,
      detail: `C9 already played ${championName(playable[0])} in ${playable[1]}/${drafts.length} drafts in this sample, and it is tagged as a main pool pick.`,
      count: playable[1],
      sampleSize: drafts.length,
    });
  }

  return insights.slice(0, 4);
}
