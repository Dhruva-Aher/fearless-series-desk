"use client";

import { useEffect, useRef, useState } from "react";
import { championName } from "@/lib/data/champions";
import { SyntheticHistoryPanel } from "./SyntheticHistoryPanel";

interface SeriesOption {
  seriesKey: string;
  label: string;
  games: number;
  format: string;
  opponent: string;
}

interface ReplayGame {
  gameIndex: number;
  date: string;
  patch: string;
  teams: Array<{ teamName: string; side: string; bans: string[]; picks: string[]; firstKill: boolean | null }>;
  actions: Array<{ order: number; type: string; teamName: string; championId: string }>;
}

interface Tendency {
  championId: string;
  count: number;
  sampleSize: number;
}

export function HistoricalReplayPanel() {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [series, setSeries] = useState<SeriesOption[]>([]);
  const [selected, setSelected] = useState("");
  const [stopAfter, setStopAfter] = useState(2);
  const [games, setGames] = useState<ReplayGame[]>([]);
  const [hidden, setHidden] = useState(0);
  const [reveal, setReveal] = useState<Array<{ gameIndex: number; teams: Array<{ teamName: string; picks: string[]; bans: string[]; won: boolean }> }>>([]);
  const [granularity, setGranularity] = useState("");
  const [spent, setSpent] = useState<string[]>([]);
  const [bans, setBans] = useState<Tendency[]>([]);
  const [note, setNote] = useState("");
  const [quality, setQuality] = useState<{ eligibleGames: number; c9Games: number; series: number } | null>(null);
  const [scopeNote, setScopeNote] = useState("");
  const loadSeqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/history")
      .then((response) => response.json())
      .then((payload) => {
        if (cancelled) return;
        setAvailable(Boolean(payload.available));
        setReason(payload.reason ?? "");
        setSeries(payload.series ?? []);
        if (payload.quality) {
          setQuality({
            eligibleGames: payload.quality.eligibleGames,
            c9Games: payload.quality.c9Games,
            series: payload.quality.validSeries,
          });
        }
        if (payload.scopes?.cloud9) {
          const cloud9 = payload.scopes.cloud9;
          setScopeNote(
            `Local Cloud9 scope: ${cloud9.games} games, first blood ${cloud9.firstBlood}/${cloud9.firstBloodSample}. Descriptive counts only. Separate from the public head-to-head snapshot.`,
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAvailable(false);
          setReason("Historical replay is unavailable in this session.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function loadSeries(seriesKey: string, revealLater: boolean, stop = stopAfter) {
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    const response = await fetch(`/api/history?series=${encodeURIComponent(seriesKey)}&stopAfter=${stop}&reveal=${revealLater ? "1" : "0"}`);
    if (!response.ok || loadSeqRef.current !== seq) return;
    const payload = await response.json();
    if (loadSeqRef.current !== seq) return;
    setGames(payload.visibleGames ?? []);
    setHidden(payload.withheldLaterGames ?? 0);
    setReveal(payload.reveal ?? []);
    setGranularity(payload.granularity ?? "");
    setSpent(payload.spentChampionIds ?? []);
    setBans(payload.predictedNextBans ?? []);
    setNote(payload.nextGamePredictionNote ?? "");
  }

  const preferred = series.find((item) => item.games >= 3 && !/lyon/i.test(item.opponent)) ?? series[0];

  return (
    <section className="border border-line bg-surface px-4 py-3" aria-labelledby="replay-heading">
      <p className="eyebrow">Historical time travel</p>
      <h2 id="replay-heading" className="mt-1 text-base font-semibold text-ink">Inspect a series before the next game</h2>
      {available === false ? (
        <div className="mt-2 space-y-1 text-sm text-muted">
          <p>{reason || "Public mode does not load restricted match reconstructions."}</p>
          <p>
            Restricted local analysis is withheld on this host. Explore the independent fictional historical exercise below to test leakage-free decision boundaries, period comparisons, and reveals without GRID data.
          </p>
          <SyntheticHistoryPanel />
        </div>
      ) : null}
      {quality ? (
        <p className="mt-2 text-xs text-muted">
          Local corpus: {quality.eligibleGames} eligible games, {quality.c9Games} Cloud9 games, {quality.series} valid series.
          Head-to-head scouting stays separate from this league count.
        </p>
      ) : null}
      {scopeNote ? <p className="mt-1 text-xs text-muted">{scopeNote}</p> : null}
      {available ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <select
            className="border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            aria-label="Historical series"
          >
            <option value="">Select a Cloud9 series</option>
            {series.map((item) => <option key={item.seriesKey} value={item.seriesKey}>{item.label}</option>)}
          </select>
          <label className="text-sm text-muted">
            Stop after game
            <input
              className="ml-2 w-14 border border-line-strong bg-surface px-2 py-1 text-ink"
              type="number"
              min={1}
              max={4}
              value={stopAfter}
              onChange={(event) => setStopAfter(Number(event.target.value))}
            />
          </label>
          <button type="button" className="touch-target border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink" disabled={!selected} onClick={() => selected && loadSeries(selected, false)}>
            Hide later games
          </button>
          <button type="button" className="touch-target border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink" disabled={!selected} onClick={() => selected && loadSeries(selected, true)}>
            Reveal what happened next
          </button>
          {preferred ? (
            <button
              type="button"
              className="touch-target border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink"
              onClick={() => {
                setSelected(preferred.seriesKey);
                setStopAfter(2);
                void loadSeries(preferred.seriesKey, false, 2);
              }}
            >
              Load a multi-game Cloud9 series
            </button>
          ) : null}
        </div>
      ) : null}
      {granularity ? <p className="mt-2 text-xs text-faint">Available granularity: {granularity}. Later recommendations are not generated from hidden games.</p> : null}
      {spent.length > 0 ? (
        <p className="mt-2 text-xs text-muted">Spent after the visible games: {spent.map(championName).join(", ")}.</p>
      ) : null}
      {bans.length > 0 ? (
        <p className="mt-1 text-xs text-muted">
          Earlier opponent ban frequencies still available: {bans.map((row) => `${championName(row.championId)} ${row.count}/${row.sampleSize}`).join(", ")}.
        </p>
      ) : null}
      {note ? <p className="mt-1 text-xs text-faint">{note}</p> : null}
      <div className="mt-3 space-y-2">
        {games.map((game) => (
          <article key={game.gameIndex} className="border border-line px-3 py-2">
            <p className="text-sm font-semibold text-ink">Game {game.gameIndex} · {game.patch} · actual historical draft</p>
            {game.teams.map((team) => (
              <p key={team.teamName} className="text-xs text-muted">
                {team.teamName} ({team.side}): {team.picks.map(championName).join(", ") || "no picks"}
                {team.firstKill === true ? " · first blood" : ""}
              </p>
            ))}
            {game.actions.length > 0 ? (
              <p className="mt-1 text-xs text-faint">
                Action order: {game.actions.slice(0, 8).map((action) => `${action.order}. ${action.type} ${championName(action.championId)}`).join(" · ")}
                {game.actions.length > 8 ? " · …" : ""}
              </p>
            ) : (
              <p className="mt-1 text-xs text-faint">Action order is unavailable for this game. Only game-level picks are shown.</p>
            )}
          </article>
        ))}
      </div>
      {hidden > 0 && reveal.length === 0 ? <p className="mt-2 text-sm text-muted">{hidden} later game{hidden === 1 ? "" : "s"} withheld.</p> : null}
      {reveal.map((game) => (
        <article key={`reveal-${game.gameIndex}`} className="mt-2 border border-cyan/30 px-3 py-2">
          <p className="text-sm font-semibold text-ink">Revealed Game {game.gameIndex} · observed outcome, not a counterfactual</p>
          {game.teams.map((team) => (
            <p key={team.teamName} className="text-xs text-muted">
              {team.teamName}: {team.picks.map(championName).join(", ")} · bans {team.bans.map(championName).join(", ") || "none"} · {team.won ? "win" : "loss"}
            </p>
          ))}
        </article>
      ))}
    </section>
  );
}
