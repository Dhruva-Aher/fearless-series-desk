"use client";

import { championName } from "@/lib/data/champions";
import { C9_POOL } from "@/lib/data/c9-pool";
import type { ModelRanking } from "@/lib/analytics/models";
import { championAvailability } from "@/lib/fearless/availability";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { TendencyPack, SeriesState } from "@/lib/types";
import type { CoachingDecision } from "@/lib/coaching/decision";
import { ChampionMark } from "./ChampionMark";
import { ScoutSkeleton } from "./ScoutSkeleton";

const ROLE_LABEL: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export function PrepOverview({
  opponentName,
  format,
  state,
  patchLabel,
  provenance,
  pack,
  loading,
  suppressedMessage,
  pickRanking,
  banRanking,
  decision,
  onDecision,
  onExploreTradeoff,
  onExploreRepair,
  onOpenDraft,
  onOpenScouting,
  onOpenPlayers,
  onCompareChampion,
  onOpenStress,
  rolePools,
  exerciseActive = false,
  exerciseOutlook,
}: {
  opponentName: string;
  format: string;
  state: SeriesState;
  patchLabel: string;
  provenance: string;
  pack: TendencyPack;
  loading: boolean;
  suppressedMessage?: string;
  pickRanking: ModelRanking | null;
  banRanking: ModelRanking | null;
  decision: CoachingDecision;
  onDecision: () => void;
  onExploreTradeoff: () => void;
  onExploreRepair?: () => void;
  onOpenDraft: () => void;
  onOpenScouting: () => void;
  onOpenPlayers: () => void;
  onCompareChampion: (championId: string) => void;
  onOpenStress?: () => void;
  rolePools?: RolePools;
  exerciseActive?: boolean;
  exerciseOutlook?: string;
}) {
  const topBan = pack.topBans[0];
  const topPick = pack.topPicks[0];
  const rankedBan = banRanking?.status === "ranked" ? banRanking.shortlist[0] : undefined;
  const rankedPick = pickRanking?.status === "ranked" ? pickRanking.shortlist[0] : undefined;
  const rolePressure = rolePools
    ? COMPETITIVE_ROLES.map((role) => {
        const tagged = Array.from(new Set(rolePools[role]));
        return {
          role,
          remaining: tagged.filter((id) => championAvailability(state, id).availableNow).length,
          tagged: tagged.length,
        };
      })
    : C9_POOL.map((entry) => ({
        role: entry.role,
        remaining: Object.keys(entry.champions).filter((id) => championAvailability(state, id).availableNow).length,
        tagged: Object.keys(entry.champions).length,
      }));
  const spentRoles = rolePressure.filter((entry) => entry.remaining < entry.tagged);
  const active = state.games.find((game) => game.gameIndex === state.activeGameIndex);

  return (
    <section className="space-y-3" aria-labelledby="prep-overview-heading">
      <header className="flex flex-wrap items-end justify-between gap-2 border-b border-line pb-2">
        <div>
          <p className="eyebrow">Match preparation</p>
          <h2 id="prep-overview-heading" className="mt-1 text-lg font-semibold tracking-tight text-ink">
            Cloud9 versus {opponentName}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {format} Fearless · Game {state.activeGameIndex} · {patchLabel}
          </p>
        </div>
        <p className="text-xs text-faint">
          {state.lockedGames?.length ?? 0} locked · {state.spentChampions.length} spent
        </p>
      </header>

      {loading ? (
        <ScoutSkeleton />
      ) : (
        <div className="space-y-3">
          <article className="border border-cyan/40 bg-surface-raised px-4 py-3">
            <p className="eyebrow text-cyan-ink">Primary coaching decision</p>
            <h3 className="mt-2 flex items-center gap-2 text-base font-semibold text-ink">
              {!exerciseActive && decision.championIds[0] ? <ChampionMark championId={decision.championIds[0]} /> : null}
              {exerciseActive ? "Game 5 exercise: compare the current series plan." : decision.headline}
            </h3>
            <p className="mt-1 text-sm text-muted">{exerciseActive ? (exerciseOutlook ?? "Hypothetical pools. This call is separate from the historical opponent sample.") : decision.explanation}</p>
            {!exerciseActive && decision.uncertainty ? <p className="mt-1 text-xs text-faint">{decision.uncertainty}</p> : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="touch-target bg-cyan px-3 py-1.5 text-sm font-semibold text-paper" onClick={exerciseActive ? onOpenStress : onDecision}>
                {exerciseActive ? "Review series stress test" : decision.actionLabel}
              </button>
              <button type="button" className="touch-target border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink" onClick={exerciseActive ? onDecision : onExploreTradeoff}>
                {exerciseActive ? "Open draft board" : "Explore Game 5 tradeoffs"}
              </button>
              {!exerciseActive && onExploreRepair ? (
                <button type="button" className="touch-target border border-cyan bg-cyan/10 px-3 py-1.5 text-sm font-semibold text-cyan-ink" onClick={onExploreRepair}>
                  See how a Game 1 pick changes Game 5
                </button>
              ) : null}
            </div>
            <p className="mt-2 text-xs text-faint">
              {exerciseActive
                ? "Hypothetical exercise pools. This call is separate from the historical opponent sample."
                : "Optional Bo5 exercise. Hypothetical pools, separate from this coaching decision."}
            </p>
          </article>
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(18rem,0.75fr)]">
          <div className="space-y-3">
            <article className="border border-line bg-surface-raised px-4 py-3">
              <p className="eyebrow">What to prepare for</p>
              {suppressedMessage ? (
                <p className="mt-2 text-sm text-muted">{suppressedMessage}</p>
              ) : pack.matchCount === 0 ? (
                <p className="mt-2 text-sm text-muted">No aggregate games are available for this opponent and patch filter.</p>
              ) : (
                <>
                  <p className="mt-2 text-xs text-muted">
                    Historical set frequency
                    {rankedBan && rankedPick
                      ? ` · shortlist ${championName(rankedBan.championId)} / ${championName(rankedPick.championId)}`
                      : ""}
                    .
                  </p>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <Finding
                      label="Most observed opponent ban"
                      championId={topBan?.championId}
                      count={topBan?.count}
                      sample={topBan?.sampleSize}
                      onCompare={onCompareChampion}
                    />
                    <Finding
                      label="Most observed opponent pick"
                      championId={topPick?.championId}
                      count={topPick?.count}
                      sample={topPick?.sampleSize}
                      onCompare={onCompareChampion}
                    />
                    <RankList title="Next observed bans" rows={pack.topBans.slice(1, 4)} onCompare={onCompareChampion} />
                    <RankList title="Next observed picks" rows={pack.topPicks.slice(1, 4)} onCompare={onCompareChampion} />
                  </div>
                </>
              )}
              <p className="mt-3 text-xs text-muted">
                {suppressedMessage
                  ? suppressedMessage
                  : `Sample: ${pack.matchCount} games${
                      pack.dateRange.from
                        ? ` · ${pack.dateRange.from === pack.dateRange.to || !pack.dateRange.to ? pack.dateRange.from : `${pack.dateRange.from}–${pack.dateRange.to}`}`
                        : ""
                    }.`}
              </p>
            </article>

            <article className="border border-line bg-surface px-4 py-3">
              <p className="eyebrow">Current shortlist</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <ShortlistBlock title="Ban shortlist" ranking={banRanking} onCompare={onCompareChampion} />
                <ShortlistBlock title="Pick shortlist" ranking={pickRanking} onCompare={onCompareChampion} />
              </div>
              <p className="mt-2 text-xs text-faint">Historical shortlist, not a next-draft prediction.</p>
              <button type="button" className="mt-2 text-xs font-semibold text-cyan-ink underline" onClick={onOpenScouting}>
                Open full scouting evidence
              </button>
            </article>
          </div>

          <aside className="space-y-3">
            <article className="border border-line bg-surface px-4 py-3">
              <div className="flex flex-wrap gap-2">
                <button type="button" className="touch-target border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink" onClick={onOpenDraft}>
                  Open draft board
                </button>
                <button type="button" className="touch-target border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink" onClick={onOpenPlayers}>
                  Open role planning
                </button>
              </div>
            </article>

            <article className="border border-line bg-surface px-4 py-3">
              <p className="eyebrow">{exerciseActive ? "Exercise role availability" : "Illustrative role availability"}</p>
              <ul className="mt-2 space-y-1 text-sm text-ink">
                {rolePressure.map((entry) => (
                  <li key={entry.role} className="flex justify-between gap-2 tabular-nums">
                    <span>{ROLE_LABEL[entry.role]}</span>
                    <span className={entry.remaining < entry.tagged ? "text-warn" : undefined}>
                      {entry.remaining}/{entry.tagged}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">
                {spentRoles.length === 0
                  ? exerciseActive
                    ? "No exercise role has lost a tagged champion in this series state."
                    : "No illustrative role has lost a tagged champion in this series state."
                  : `${spentRoles.map((entry) => ROLE_LABEL[entry.role]).join(", ")} reduced.`}
                {" "}{exerciseActive ? "Hypothetical exercise pools, not a roster." : "Illustrative tags, not a roster."}
              </p>
            </article>

            <article className="border border-line bg-surface px-4 py-3">
              <p className="eyebrow">Game {state.activeGameIndex} board</p>
              <BoardLine label="C9" ids={active?.plannedPicks ?? []} empty="No C9 picks planned." />
              <BoardLine label="Opponent" ids={active?.opponentPicks ?? []} empty="No opponent picks planned." />
              <BoardLine label="Bans" ids={active?.priorityBans ?? []} empty="No priority bans planned." />
            </article>

            <p className="text-xs text-faint">{provenance}</p>
          </aside>
        </div>
        </div>
      )}
    </section>
  );
}

function BoardLine({ label, ids, empty }: { label: string; ids: string[]; empty: string }) {
  return (
    <div className="mt-2">
      <p className="text-xs font-semibold text-muted">{label}</p>
      {ids.length === 0 ? (
        <p className="text-xs text-faint">{empty}</p>
      ) : (
        <ul className="mt-1 flex flex-wrap gap-1.5">
          {ids.map((championId) => (
            <li key={championId} className="inline-flex items-center gap-1 border border-line px-1.5 py-0.5 text-xs text-ink">
              <ChampionMark championId={championId} size="sm" />
              {championName(championId)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ShortlistBlock({
  title,
  ranking,
  onCompare,
}: {
  title: string;
  ranking: ModelRanking | null;
  onCompare: (championId: string) => void;
}) {
  if (!ranking) return <p className="text-sm text-muted">{title} is unavailable until the snapshot loads.</p>;
  if (ranking.status === "abstain") {
    return (
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-faint">{title}</p>
        <p className="mt-1 text-sm text-muted">{ranking.message}</p>
      </div>
    );
  }
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{title}</p>
      <ol className="mt-2 space-y-1">
        {ranking.shortlist.map((candidate) => (
          <li key={candidate.championId} className="flex items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-2 text-ink">
              <ChampionMark championId={candidate.championId} size="sm" />
              {championName(candidate.championId)}
            </span>
            <button type="button" className="tabular-nums text-xs font-semibold text-cyan-ink" onClick={() => onCompare(candidate.championId)}>
              {candidate.count}/{candidate.opportunities}
            </button>
          </li>
        ))}
      </ol>
      {ranking.scope?.label ? <p className="mt-1 text-xs text-faint">{ranking.scope.label}</p> : null}
    </div>
  );
}

function RankList({
  title,
  rows,
  onCompare,
}: {
  title: string;
  rows: TendencyPack["topBans"];
  onCompare: (championId: string) => void;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{title}</p>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm text-muted">No further repeated champions in this scope.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {rows.map((row) => (
            <li key={row.championId} className="flex items-center justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-2 text-ink">
                <ChampionMark championId={row.championId} size="sm" />
                {championName(row.championId)}
              </span>
              <button type="button" className="tabular-nums text-xs font-semibold text-cyan-ink" onClick={() => onCompare(row.championId)}>
                {row.count}/{row.sampleSize}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Finding({
  label,
  championId,
  count,
  sample,
  onCompare,
}: {
  label: string;
  championId?: string;
  count?: number;
  sample?: number;
  onCompare: (championId: string) => void;
}) {
  if (!championId || count === undefined || sample === undefined) {
    return (
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-faint">{label}</p>
        <p className="mt-1 text-sm text-muted">No repeated champion in this scope.</p>
      </div>
    );
  }
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{label}</p>
      <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-ink">
        <ChampionMark championId={championId} />
        {championName(championId)}
        <span className="tabular-nums font-medium text-muted">{count}/{sample}</span>
      </p>
      <button
        type="button"
        className="mt-2 text-xs font-semibold text-cyan-ink underline"
        onClick={() => onCompare(championId)}
      >
        Compare {championName(championId)}
      </button>
    </div>
  );
}
