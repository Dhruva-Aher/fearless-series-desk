"use client";

import { useEffect, useMemo, useState } from "react";
import { OPPONENTS } from "@/lib/data/opponents";
import { registerChampionNames } from "@/lib/data/champions";
import { emptyScoutSummary, type ScoutSnapshotApiPayload } from "@/lib/data/scout-snapshot";
import { createEmptySeries, updateGamePlan } from "@/lib/fearless/engine";
import type { SeriesFormat, SeriesState } from "@/lib/types";
import { OnePager } from "./OnePager";
import { PoolStress } from "./PoolStress";
import { RightNowPanel } from "./RightNowPanel";
import { SelfScoutPanel } from "./SelfScoutPanel";
import { SeriesTree } from "./SeriesTree";
import { TendencyPanel } from "./TendencyPanel";
import { WinImpactPanel } from "./WinImpactPanel";

const SECTIONS = [
  ["#tendencies", "1. Tendencies"],
  ["#series-tree", "2. Series plan"],
  ["#pool-stress", "3. Pool check"],
  ["#series-one-pager", "4. One-pager"],
] as const;

export function SeriesDesk() {
  const [opponentId, setOpponentId] = useState(OPPONENTS[0].id);
  const [format, setFormat] = useState<SeriesFormat>("Bo3");
  const [patch, setPatch] = useState<string | "all">("all");
  const [snapshot, setSnapshot] = useState<ScoutSnapshotApiPayload | null>(null);
  const [provenance, setProvenance] = useState("Loading official GRID aggregate snapshot…");
  const [loadingScout, setLoadingScout] = useState(true);
  const [state, setState] = useState<SeriesState>(() =>
    createEmptySeries({
      format: "Bo3",
      opponentId: OPPONENTS[0].id,
      patch: "15.22",
    }),
  );

  useEffect(() => {
    let cancelled = false;
    setSnapshot(null);
    setLoadingScout(true);
    setProvenance("Loading official GRID aggregate snapshot…");
    fetch(`/api/scout?opponent=${encodeURIComponent(opponentId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Scout request failed (${res.status})`);
        return res.json() as Promise<ScoutSnapshotApiPayload>;
      })
      .then((payload) => {
        if (cancelled) return;
        if (payload.opponentId !== opponentId || !payload.summaries.all) {
          throw new Error("Aggregate snapshot response does not match the selected opponent.");
        }
        registerChampionNames(payload.championNames);
        setSnapshot(payload);
        setProvenance(payload.provenance);
        const nextPatches = Object.keys(payload.summaries)
          .filter((value) => value !== "all")
          .sort()
          .reverse();
        const selectedPatch = nextPatches[0] ?? "15.22";
        setPatch("all");
        setState((s) => ({
          ...s,
          opponentId,
          patch: selectedPatch,
        }));
      })
      .catch(() => {
        if (cancelled) return;
        setSnapshot(null);
        setProvenance("Official GRID aggregate snapshot unavailable; no sample data is being substituted.");
      })
      .finally(() => {
        if (!cancelled) setLoadingScout(false);
      });
    return () => {
      cancelled = true;
    };
  }, [opponentId]);

  const patches = useMemo(
    () =>
      Object.keys(snapshot?.summaries ?? {})
        .filter((value) => value !== "all")
        .sort()
        .reverse(),
    [snapshot],
  );
  const summary =
    snapshot?.summaries[patch] ??
    snapshot?.summaries.all ??
    emptyScoutSummary(opponentId, patch);
  const { pack, winImpact: impact, selfScout: scout } = summary;

  const active = state.games.find((g) => g.gameIndex === state.activeGameIndex)!;
  const opponentName =
    OPPONENTS.find((o) => o.id === opponentId)?.name ?? opponentId;

  function reloadSeries(nextOpponent: string, nextFormat: SeriesFormat) {
    setOpponentId(nextOpponent);
    setFormat(nextFormat);
    setPatch("all");
    setState(
      createEmptySeries({
        format: nextFormat,
        opponentId: nextOpponent,
        patch: "15.22",
      }),
    );
  }

  function seedFlyQuestPlan() {
    let next = createEmptySeries({
      format: "Bo3",
      opponentId: "fly",
      patch: "15.22",
    });
    setOpponentId("fly");
    setFormat("Bo3");
    setPatch("all");
    next = updateGamePlan(next, 1, {
      priorityBans: ["aatrox", "xinzhao", "tristana", "ezreal", "nautilus"],
      plannedPicks: ["ksante", "sejuani", "azir", "jinx", "rakan"],
      opponentPicks: ["ornn", "maokai", "ahri", "varus", "rell"],
      winCondition:
        "Deny Xin/Aatrox G1 pair. Play Sejuani stack fights; Azir mid control into Herald.",
      branchIfDenied: [
        { denied: "sejuani", replaceWith: "nocturne" },
        { denied: "azir", replaceWith: "orianna" },
      ],
    });
    next = updateGamePlan(next, 2, {
      priorityBans: ["rumble", "zyra", "akali", "xayah", "leona"],
      plannedPicks: ["renekton", "vi", "orianna", "kai_sa", "alistar"],
      opponentPicks: ["rumble", "skarner", "tristana", "xayah", "leona"],
      winCondition:
        "If Sejuani spent, pivot Vi engage. Expect their G2 Xayah/Leona or Tristana package.",
      branchIfDenied: [{ denied: "vi", replaceWith: "xinzhao" }],
    });
    next = updateGamePlan(next, 3, {
      priorityBans: ["skarner", "sylas", "xayah", "rell", "jayce"],
      plannedPicks: ["gnar", "nocturne", "viktor", "ziggs", "braum"],
      opponentPicks: ["jayce", "zyra", "sylas", "ezreal", "bard"],
      winCondition:
        "Fearless leftovers: poke/siege if engage tanks are spent. Watch their Zyra/Skarner answers.",
      branchIfDenied: [],
    });
    setState(next);
  }

  return (
    <div className="mx-auto min-h-screen w-full max-w-[90rem] px-4 pb-20 pt-6 sm:px-6 lg:px-8">
      <header className="no-print rise-in mb-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent-text">
              Cloud9 · LoL coaching
            </p>
            <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">
              Fearless Series Desk
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">
              Plan a Fearless series in four steps: read opponent tendencies, build
              the G1–G5 draft, check whether C9 can play the picks, then print a
              one-pager.
            </p>
          </div>
          <div className="rounded-sm border border-[var(--line)] bg-white/80 px-3 py-2 text-sm text-muted lg:max-w-sm lg:text-right">
            <p role="status" aria-live="polite" aria-atomic="true">
              {loadingScout ? "Loading opponent drafts…" : provenance}
            </p>
            <p className="mt-1 text-xs">Category 2</p>
          </div>
        </div>

        <details open className="mt-5 rounded-sm border border-[var(--line)] bg-white/80 px-4 py-3">
          <summary className="touch-target text-sm font-semibold text-ink">
            How to use this desk
          </summary>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted">
            <li>
              Choose the opponent, series format, and patch window. Tendencies always
              show count/sample size.
            </li>
            <li>
              Plan bans and picks for each game. Under Fearless, every picked champion
              is unavailable later. Bans do not spend champions.
            </li>
            <li>
              Check the pool tags (illustrative, not live roster data): Main is a
              comfort pick, Pocket is situational, No owner is a red flag.
            </li>
            <li>Print the one-pager for the series meeting.</li>
          </ol>
        </details>

        <form
          className="mt-5 grid gap-3 border-y border-[var(--line)] py-4 sm:grid-cols-2 lg:grid-cols-4"
          onSubmit={(e) => e.preventDefault()}
        >
          <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-muted" htmlFor="opponent">
            Opponent
            <select
              id="opponent"
              name="opponent"
              className="touch-target w-full rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
              value={opponentId}
              onChange={(e) => reloadSeries(e.target.value, format)}
            >
              {OPPONENTS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-muted" htmlFor="format">
            Series format
            <select
              id="format"
              name="format"
              className="touch-target w-full rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
              value={format}
              onChange={(e) =>
                reloadSeries(opponentId, e.target.value as SeriesFormat)
              }
            >
              <option value="Bo3">Bo3 Fearless · 3 games</option>
              <option value="Bo5">Bo5 Fearless · 5 games</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-muted" htmlFor="patch">
            Patch window
            <select
              id="patch"
              name="patch"
              className="touch-target w-full rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
              value={patch}
              onChange={(e) => {
                const value = e.target.value as string | "all";
                setPatch(value);
                setState((s) => ({
                  ...s,
                  patch: value === "all" ? patches[0] ?? s.patch : value,
                }));
              }}
            >
              <option value="all">All patches</option>
              {patches.map((p) => (
                <option key={p} value={p}>
                  Patch {p}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col justify-end">
            <button
              type="button"
              onClick={seedFlyQuestPlan}
              className="touch-target w-full rounded-sm bg-ink px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cyan hover:text-ink active:bg-cyan-active active:text-white"
            >
              Load sample C9 vs FlyQuest plan
            </button>
          </div>
        </form>

        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <p className="rounded-sm bg-white/80 px-3 py-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Scouting
            </span>
            {opponentName}
          </p>
          <p className="rounded-sm bg-white/80 px-3 py-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Draft sample
            </span>
            {loadingScout ? "Loading…" : `${pack.matchCount} games`}
          </p>
          <p className="rounded-sm bg-white/80 px-3 py-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Active game
            </span>
            Game {active.gameIndex} of {state.format}
          </p>
          <p className="rounded-sm bg-white/80 px-3 py-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Spent champions
            </span>
            {state.spentChampions.length}
          </p>
        </div>

        <nav
          className="sticky top-0 z-20 -mx-4 mt-4 flex gap-2 overflow-x-auto border-y border-[var(--line)] bg-paper/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
          aria-label="Desk sections"
        >
          {SECTIONS.map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="touch-target shrink-0 rounded-sm border border-[var(--line)] bg-white px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-cyan/10 active:bg-cyan/20"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>

      <main id="main-content" className="no-print grid gap-12">
        <RightNowPanel
          state={state}
          pack={pack}
          impact={impact}
          loading={loadingScout || snapshot?.opponentId !== opponentId}
        />

        <div id="tendencies">
          <TendencyPanel pack={pack} loading={loadingScout} />
        </div>

        <WinImpactPanel impact={impact} opponentName={opponentName} loading={loadingScout} />

        <SelfScoutPanel
          opponentName={opponentName}
          scout={scout}
          loading={loadingScout}
        />

        <SeriesTree state={state} onChange={setState} />

        <section
          id="pool-stress"
          className="section-anchor rise-in"
          aria-labelledby="pool-stress-heading"
        >
          <header className="mb-3 border-b border-[var(--line)] pb-3">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
              Step 3 · C9 pool stress
            </p>
            <h2
              id="pool-stress-heading"
              className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight"
            >
              Can we actually play this?
            </h2>
            <p className="mt-1 text-sm text-muted">
              Checking Game {active.gameIndex} C9 picks against illustrative role
              pools. This is a coaching checklist, not a live roster claim.
            </p>
          </header>
          <PoolStress plannedPicks={active.plannedPicks} />
        </section>
      </main>

      <div className="mt-12">
        <OnePager
          state={state}
          pack={pack}
          impact={impact}
          scout={scout}
          provenance={provenance}
          scope={snapshot?.scope ?? ""}
        />
      </div>
    </div>
  );
}
