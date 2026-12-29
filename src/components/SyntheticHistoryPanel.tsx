"use client";

import { useMemo, useState } from "react";
import { championName } from "@/lib/data/champions";
import { pct } from "@/lib/format";
import {
  buildSyntheticBoundaryView,
  buildSyntheticScopeSummary,
  listSyntheticSeries,
  revealSyntheticOutcome,
  SYNTHETIC_OPPONENTS,
  type SyntheticOpponentId,
  type SyntheticScopeId,
} from "@/lib/history/synthetic";
import { ChampionMark } from "./ChampionMark";

const SCOPE_OPTIONS: Array<{ id: SyntheticScopeId; label: string }> = [
  { id: "opponent-all", label: "All synthetic series" },
  { id: "opponent-split-a", label: "Split A (earlier)" },
  { id: "opponent-split-b", label: "Split B (recent)" },
  { id: "synthetic-league", label: "Synthetic league baseline" },
];

export function SyntheticHistoryPanel() {
  const [opponentId, setOpponentId] = useState<SyntheticOpponentId>("northbridge");
  const [compareLeft, setCompareLeft] = useState<SyntheticScopeId>("opponent-split-a");
  const [compareRight, setCompareRight] = useState<SyntheticScopeId>("opponent-split-b");
  const seriesOptions = useMemo(() => listSyntheticSeries(opponentId), [opponentId]);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(seriesOptions[0]?.seriesId ?? "syn-nb-4");
  const activeSeriesId = seriesOptions.some((s) => s.seriesId === selectedSeriesId)
    ? selectedSeriesId
    : seriesOptions[0]?.seriesId ?? "syn-nb-4";
  const activeSeries = seriesOptions.find((s) => s.seriesId === activeSeriesId) ?? seriesOptions[0];
  const [stopAfter, setStopAfter] = useState<number>(1);
  const maxStop = Math.max(1, (activeSeries?.games ?? 2) - 1);
  const safeStop = Math.min(stopAfter, maxStop);
  const [chosenPlan, setChosenPlan] = useState<string>("plan-original");
  const [revealed, setRevealed] = useState(false);

  const leftSummary = useMemo(() => buildSyntheticScopeSummary(opponentId, compareLeft), [opponentId, compareLeft]);
  const rightSummary = useMemo(() => buildSyntheticScopeSummary(opponentId, compareRight), [opponentId, compareRight]);
  const boundary = useMemo(
    () => buildSyntheticBoundaryView(opponentId, activeSeriesId, safeStop),
    [opponentId, activeSeriesId, safeStop],
  );
  const outcome = useMemo(
    () => (revealed ? revealSyntheticOutcome(opponentId, activeSeriesId, safeStop, chosenPlan) : null),
    [revealed, opponentId, activeSeriesId, safeStop, chosenPlan],
  );

  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="border border-cyan/40 bg-cyan/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-ink">
            Synthetic historical exercise
          </span>
          <span className="text-xs text-faint">Fictional teams &amp; matches · zero GRID records</span>
        </div>
        <label className="text-xs text-muted">
          Fictional opponent
          <select
            className="ml-2 border border-line-strong bg-surface px-2 py-1 text-sm text-ink"
            value={opponentId}
            onChange={(event) => {
              setOpponentId(event.target.value as SyntheticOpponentId);
              setRevealed(false);
            }}
          >
            {SYNTHETIC_OPPONENTS.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <ScopeCard
          label="Period / scope A"
          scope={compareLeft}
          onScopeChange={setCompareLeft}
          summary={leftSummary}
        />
        <ScopeCard
          label="Period / scope B"
          scope={compareRight}
          onScopeChange={setCompareRight}
          summary={rightSummary}
        />
      </div>

      <div className="border border-line bg-surface-raised px-3 py-3 space-y-2">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-muted">
            Decision series
            <select
              className="ml-2 border border-line-strong bg-surface px-2 py-1 text-sm text-ink"
              value={activeSeriesId}
              onChange={(event) => {
                setSelectedSeriesId(event.target.value);
                setStopAfter(1);
                setRevealed(false);
              }}
            >
              {seriesOptions.map((item) => (
                <option key={item.seriesId} value={item.seriesId}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-muted">
            Stop after game
            <select
              className="ml-2 border border-line-strong bg-surface px-2 py-1 text-sm text-ink"
              value={safeStop}
              onChange={(event) => {
                setStopAfter(Number(event.target.value));
                setRevealed(false);
              }}
            >
              {Array.from({ length: maxStop }, (_, idx) => idx + 1).map((n) => (
                <option key={n} value={n}>Game {n}</option>
              ))}
            </select>
          </label>
        </div>

        <p className="text-xs text-faint">{boundary.leakageNote}</p>
        <p className="text-xs text-muted">
          Pre-boundary evidence: {boundary.priorHistory.gamesPlayed} games across {boundary.priorHistory.seriesCount} independent synthetic series
          {boundary.priorHistory.topBans.length > 0
            ? ` · top earlier bans: ${boundary.priorHistory.topBans.slice(0, 3).map((r) => `${championName(r.championId)} ${r.banCount}/${r.gamesPlayed}`).join(", ")}`
            : " · insufficient prior evidence for this opponent."}
          {boundary.spentChampionIds.length > 0
            ? ` · spent after Game ${safeStop}: ${boundary.spentChampionIds.map(championName).join(", ")}.`
            : ""}
        </p>

        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Choose a coaching plan before reveal</p>
          <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
            {boundary.decisionOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`touch-target border px-3 py-1.5 text-left text-xs font-semibold ${
                  chosenPlan === opt.id ? "border-cyan bg-cyan/15 text-ink" : "border-line-strong bg-surface text-muted"
                }`}
                onClick={() => setChosenPlan(opt.id)}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              className="touch-target bg-cyan px-3 py-1.5 text-xs font-semibold text-paper"
              onClick={() => setRevealed((prev) => !prev)}
            >
              {revealed ? "Hide later synthetic outcome" : `Reveal ${boundary.withheldGames} later game${boundary.withheldGames === 1 ? "" : "s"}`}
            </button>
          </div>
        </div>

        {outcome ? (
          <div className="mt-2 space-y-2 border border-cyan/30 bg-surface px-3 py-2">
            <p className="text-xs font-semibold text-cyan-ink">
              Revealed synthetic outcome (observed fictional game{outcome.revealedGames.length === 1 ? "" : "s"}, not causality)
            </p>
            {outcome.revealedGames.map((game) => (
              <p key={game.gameIndex} className="text-xs text-muted">
                Game {game.gameIndex}: {game.away.teamName} banned {game.away.bans.map(championName).join(", ")} · picked {game.away.picks.map(championName).join(", ")}.
              </p>
            ))}
            <ul className="space-y-1 text-xs text-ink">
              {outcome.planComparison.map((row) => (
                <li key={row.optionId}>
                  <span className="font-semibold">{row.label}:</span> {row.outcomeNote}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-faint">{outcome.evidenceCaveat}</p>
          </div>
        ) : (
          <p className="text-xs text-faint">{boundary.withheldGames} later synthetic game{boundary.withheldGames === 1 ? "" : "s"} withheld until you reveal.</p>
        )}
      </div>
    </div>
  );
}

function ScopeCard({
  label,
  scope,
  onScopeChange,
  summary,
}: {
  label: string;
  scope: SyntheticScopeId;
  onScopeChange: (scope: SyntheticScopeId) => void;
  summary: ReturnType<typeof buildSyntheticScopeSummary>;
}) {
  return (
    <div className="border border-line bg-surface-raised px-3 py-2 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-faint">{label}</span>
        <select
          className="border border-line-strong bg-surface px-2 py-0.5 text-xs text-ink"
          value={scope}
          onChange={(event) => onScopeChange(event.target.value as SyntheticScopeId)}
        >
          {SCOPE_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>{opt.label}</option>
          ))}
        </select>
      </div>
      <p className="text-xs font-semibold text-ink">{summary.label}</p>
      <p className="text-[11px] text-faint">
        {summary.gamesPlayed} games · {summary.seriesCount} series · {summary.teamGames} team-game records
        {summary.dateRange.from ? ` · ${summary.dateRange.from} to ${summary.dateRange.to}` : ""}
      </p>
      <ul className="space-y-1">
        {summary.topBans.slice(0, 4).map((row) => (
          <li key={row.championId} className="flex items-center gap-2 text-xs text-ink">
            <ChampionMark championId={row.championId} size="sm" />
            <span>
              {championName(row.championId)} · ban {row.banCount}/{row.gamesPlayed}
              {row.banRate.interval ? ` (${pct(row.banRate.interval.lower)}–${pct(row.banRate.interval.upper)} CI)` : ""}
              {row.sparseWarning ? " · sparse" : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
