import type { HistoricalDraft, TendencyPack } from "@/lib/types";
import { listPatches, computeTendencyPack } from "@/lib/tendencies/compute";
import { buildSelfScout, type SelfScout } from "@/lib/insights/selfScout";
import { buildWinImpact, type WinImpact } from "@/lib/insights/winImpact";

export interface ScoutSummary {
  pack: TendencyPack;
  winImpact: WinImpact;
  selfScout: SelfScout;
}

export interface ScoutSnapshot {
  snapshotDate: string;
  totalGames: number;
  opponentCount: number;
  scope: string;
  championNames: Record<string, string>;
  opponents: Record<string, Record<string, ScoutSummary>>;
}

export interface ScoutSnapshotApiPayload {
  source: "aggregate-snapshot";
  opponentId: string;
  snapshotDate: string;
  provenance: string;
  scope: string;
  championNames: Record<string, string>;
  summaries: Record<string, ScoutSummary>;
}

export function buildOpponentScoutSummaries(
  opponentId: string,
  drafts: HistoricalDraft[],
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
        },
      ];
    }),
  );
}

export function buildScoutSnapshot(
  datasets: Array<{ opponentId: string; drafts: HistoricalDraft[] }>,
  championNames: Record<string, string>,
  snapshotDate: string,
): ScoutSnapshot {
  const opponents = Object.fromEntries(
    datasets.map(({ opponentId, drafts }) => [
      opponentId,
      buildOpponentScoutSummaries(opponentId, drafts),
    ]),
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
  };
}

export function scoutSnapshotApiPayload(
  snapshot: ScoutSnapshot,
  opponentId: string,
): ScoutSnapshotApiPayload | null {
  const summaries = snapshot.opponents[opponentId];
  if (!summaries) return null;

  return {
    source: "aggregate-snapshot",
    opponentId,
    snapshotDate: snapshot.snapshotDate,
    provenance: `Official GRID aggregate snapshot · ${snapshot.snapshotDate} · ${snapshot.totalGames} C9 games across ${snapshot.opponentCount} opponents; this view is C9 vs ${opponentId}.`,
    scope: snapshot.scope,
    championNames: snapshot.championNames,
    summaries,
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
  };
}