"use client";

import { useEffect, useState } from "react";
import { championName } from "@/lib/data/champions";
import type { GameBucket, HistoricalScopeId, HistoricalScopeView } from "@/lib/grid/scopes";
import { ChampionMark } from "./ChampionMark";

const SCOPES: Array<{ id: HistoricalScopeId; label: string }> = [
  { id: "head-to-head", label: "Opponent versus Cloud9" },
  { id: "opponent-all", label: "Opponent versus all local teams" },
  { id: "cloud9-all", label: "Cloud9 versus all local teams" },
  { id: "league", label: "League team-game baseline" },
];

export function LocalScopePanel({
  opponentId,
  opponentName,
}: {
  opponentId: string;
  opponentName: string;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<HistoricalScopeId>("head-to-head");
  const [patch, setPatch] = useState("all");
  const [game, setGame] = useState<GameBucket>("all");
  const [patches, setPatches] = useState<string[]>([]);
  const [view, setView] = useState<HistoricalScopeView | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ scope, opponent: opponentId, patch, game });
    fetch(`/api/history?${params.toString()}`)
      .then((response) => response.json())
      .then((payload) => {
        if (cancelled) return;
        setAvailable(Boolean(payload.available));
        setReason(payload.reason ?? payload.error ?? "");
        setPatches(payload.patches ?? []);
        setView(payload.view ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setAvailable(false);
          setReason("Local historical scopes are unavailable in this session.");
          setView(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [scope, opponentId, patch, game]);

  return (
    <section className="border border-line bg-surface px-4 py-3" aria-labelledby="local-scope-heading">
      <p className="eyebrow">Local historical scopes</p>
      <h2 id="local-scope-heading" className="mt-1 text-base font-semibold text-ink">
        Keep opponent context separate from the league baseline
      </h2>
      {available === false ? (
        <div className="mt-2 space-y-1 text-sm text-muted">
          <p>{reason || "Public mode keeps the Cloud9 head-to-head snapshot. Broader local scopes need the authorized GRID folder."}</p>
          <p>
            Verified historical aggregate: use the opponent ban and pick counts on this Scouting view. Those figures come from the public Cloud9 snapshot and include sample sizes.
          </p>
          <p>
            Locally available restricted analysis: opponent-versus-all-teams, league baseline, and series replay stay off this host. Hypothetical Game 5 pools and coach-entered profiles remain available for planning.
          </p>
        </div>
      ) : null}
      {available ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <label className="text-xs text-muted">
            Scope
            <select className="ml-2 border border-line-strong bg-surface px-2 py-1 text-sm text-ink" value={scope} onChange={(event) => setScope(event.target.value as HistoricalScopeId)}>
              {SCOPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted">
            Patch
            <select className="ml-2 border border-line-strong bg-surface px-2 py-1 text-sm text-ink" value={patch} onChange={(event) => setPatch(event.target.value)}>
              <option value="all">All patches</option>
              {patches.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-xs text-muted">
            Game
            <select className="ml-2 border border-line-strong bg-surface px-2 py-1 text-sm text-ink" value={game} onChange={(event) => setGame(event.target.value as GameBucket)}>
              <option value="all">All games</option>
              <option value="1">Game 1</option>
              <option value="2">Game 2</option>
              <option value="later">Games 3–5</option>
            </select>
          </label>
        </div>
      ) : null}
      {view ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm font-semibold text-ink">{view.label}</p>
          <p className="text-xs text-muted">{view.population}</p>
          <p className="text-xs text-muted">
            Sample: {view.games} games · {view.teamGames} team records
            {view.dateRange.from ? ` · ${view.dateRange.from} to ${view.dateRange.to}` : ""}
            {view.patch !== "all" ? ` · patch ${view.patch}` : " · all patches"}
            {scope === "head-to-head" || scope === "opponent-all" ? ` · ${opponentName}` : ""}
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <CountList title="Most observed bans" rows={view.topBans} />
            <CountList title="Most observed picks" rows={view.topPicks} />
          </div>
          <p className="text-xs text-muted">
            Game 1 bans use {view.gameSplit.game1.games} team records. Games 3–5 bans use {view.gameSplit.later.games} team records.
            {view.gameSplit.game1.topBans[0] ? ` Game 1 most banned: ${championName(view.gameSplit.game1.topBans[0].championId)} ${view.gameSplit.game1.topBans[0].count}/${view.gameSplit.game1.topBans[0].sampleSize}.` : ""}
            {view.gameSplit.later.topBans[0] ? ` Later-game most banned: ${championName(view.gameSplit.later.topBans[0].championId)} ${view.gameSplit.later.topBans[0].count}/${view.gameSplit.later.topBans[0].sampleSize}.` : ""}
          </p>
          <p className="text-xs text-muted">
            First blood {view.firstBlood}/{view.firstBloodSample}.
            First tower {view.firstTower}/{view.firstTowerSample} in games with an exclusive first-tower flag.
            First void grub {view.firstVoidGrub}/{view.firstVoidGrubSample} where that flag was exclusive.
            Blue first blood {view.side.blue.firstBlood}/{view.side.blue.firstBloodSample}. Red first blood {view.side.red.firstBlood}/{view.side.red.firstBloodSample}.
          </p>
          {view.jungleMacro.length > 0 ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Jungle champion and early flags</p>
              <ul className="mt-1 space-y-1">
                {view.jungleMacro.map((row) => (
                  <li key={row.championId} className="flex items-center gap-2 text-xs text-ink">
                    <ChampionMark championId={row.championId} size="sm" />
                    <span>
                      {championName(row.championId)} · {row.games} inferred jungle games · first blood {row.firstBlood}/{row.firstBloodSample} · first tower {row.firstTower}/{row.firstTowerSample}. Descriptive association only.
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-faint">
              Jungle-champion associations are withheld until a champion has at least 8 inferred games in this scope. Inference used {view.jungleInferenceGames} team records.
            </p>
          )}
          <ul className="space-y-1 text-xs text-faint">
            {view.notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function CountList({ title, rows }: { title: string; rows: Array<{ championId: string; count: number; sampleSize: number }> }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</p>
      <ul className="mt-1 space-y-1">
        {rows.slice(0, 5).map((row) => (
          <li key={row.championId} className="flex items-center gap-2 text-sm text-ink">
            <ChampionMark championId={row.championId} size="sm" />
            <span>{championName(row.championId)} {row.count}/{row.sampleSize}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
