"use client";

import { useEffect, useMemo, useState } from "react";
import { OPPONENTS } from "@/lib/data/opponents";
import {
  BO5_TRADEOFF_ALTERNATE_ID,
  BO5_TRADEOFF_CHAMPION_ID,
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
  createFlyQuestDemoPlan,
} from "@/lib/data/demo-plan";
import { compareTradeoffFromState } from "@/lib/data/tradeoff-comparison";
import { comparePatchesDescending } from "@/lib/data/patches";
import { registerChampionNames } from "@/lib/data/champions";
import { emptyScoutSummary, type ScoutSnapshotApiPayload } from "@/lib/data/scout-snapshot";
import { createEmptySeries, hasPlanContent } from "@/lib/fearless/engine";
import { applyChampionScenario, championRolePools, illustrativeC9RolePools } from "@/lib/scenario/simulate";
import { championName } from "@/lib/data/champions";
import type { SeriesFormat, SeriesState } from "@/lib/types";
import { OnePager } from "./OnePager";
import { PlayerScoutPanel } from "./PlayerScoutPanel";
import { PoolStress } from "./PoolStress";
import { RightNowPanel } from "./RightNowPanel";
import { ScenarioSimulator } from "./ScenarioSimulator";
import { SelfScoutPanel } from "./SelfScoutPanel";
import { SeriesTree } from "./SeriesTree";
import { TendencyPanel } from "./TendencyPanel";
import { WinImpactPanel } from "./WinImpactPanel";

type DeskTab = "read" | "players" | "scenario" | "tendencies";
type Workspace = "draft" | "analysis";

export function SeriesDesk() {
  const [opponentId, setOpponentId] = useState(OPPONENTS[0].id);
  const [format, setFormat] = useState<SeriesFormat>("Bo3");
  const [patch, setPatch] = useState<string | "all">("all");
  const [snapshot, setSnapshot] = useState<ScoutSnapshotApiPayload | null>(null);
  const [provenance, setProvenance] = useState("Loading official GRID aggregate snapshot…");
  const [loadingScout, setLoadingScout] = useState(true);
  // Bumped whenever the series is replaced so planner-local UI state (search
  // boxes, backup draft selections) starts fresh for the new series.
  const [seriesKey, setSeriesKey] = useState(0);
  const [deskTab, setDeskTab] = useState<DeskTab>("read");
  const [workspace, setWorkspace] = useState<Workspace>("draft");
  const [tradeoffDemo, setTradeoffDemo] = useState(false);
  const [undoState, setUndoState] = useState<SeriesState | null>(null);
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
          .sort(comparePatchesDescending);
        const selectedPatch = nextPatches[0] ?? "15.22";
        setPatch("all");
        setState((s) => ({
          ...s,
          opponentId,
          patch: selectedPatch,
        }));
        if (payload.playerIntelligencePending) {
          const poll = async () => {
            for (let attempt = 0; attempt < 20 && !cancelled; attempt += 1) {
              await new Promise((resolve) => setTimeout(resolve, 500));
              const retry = await fetch(`/api/scout?opponent=${encodeURIComponent(opponentId)}`);
              if (!retry.ok) return;
              const next = await retry.json() as ScoutSnapshotApiPayload;
              if (cancelled || next.opponentId !== opponentId) return;
              if (!next.playerIntelligencePending) {
                setSnapshot(next);
                setProvenance(next.provenance);
                return;
              }
            }
          };
          void poll();
        }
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
        .sort(comparePatchesDescending),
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

  function confirmReplacePlan(action: string): boolean {
    if (!hasPlanContent(state)) return true;
    return window.confirm(
      `${action} replaces the current series plan (picks, bans, locks, notes). Continue?`,
    );
  }

  function reloadSeries(nextOpponent: string, nextFormat: SeriesFormat) {
    const action =
      nextOpponent !== opponentId ? "Changing the opponent" : "Changing the series format";
    if (!confirmReplacePlan(action)) return;
    setSeriesKey((key) => key + 1);
    setOpponentId(nextOpponent);
    setFormat(nextFormat);
    setPatch("all");
    setTradeoffDemo(false);
    setUndoState(null);
    setState(
      createEmptySeries({
        format: nextFormat,
        opponentId: nextOpponent,
        patch: "15.22",
      }),
    );
  }

  function seedFlyQuestPlan() {
    if (!confirmReplacePlan("Loading the sample plan")) return;
    setSeriesKey((key) => key + 1);
    setOpponentId("fly");
    setFormat("Bo3");
    setPatch("all");
    setState(createFlyQuestDemoPlan());
    setTradeoffDemo(false);
    setUndoState(null);
  }

  function seedBo5Tradeoff() {
    if (!confirmReplacePlan("Loading the Game 5 tradeoff exercise")) return;
    setSeriesKey((key) => key + 1);
    setOpponentId("fly");
    setFormat("Bo5");
    setPatch("all");
    setDeskTab("scenario");
    setWorkspace("analysis");
    setState(createBo5TradeoffPlan());
    setTradeoffDemo(true);
    setUndoState(null);
  }

  function commitPlan(next: SeriesState) {
    setUndoState(state);
    setState(next);
  }

  const tabs: Array<{ id: DeskTab; label: string }> = [
    { id: "read", label: "Right now" },
    { id: "players", label: "Players" },
    { id: "scenario", label: "What-if" },
    { id: "tendencies", label: "Tendencies" },
  ];
  const opponentObservedPickIds = pack.topPicks.map((row) => row.championId);
  const demoComparison = tradeoffDemo ? compareTradeoffFromState(state) : null;
  const lockPools = tradeoffDemo
    ? bo5TradeoffRolePools()
    : {
        c9: illustrativeC9RolePools(),
        opponent: championRolePools([
          ...state.games.flatMap((game) => game.opponentPicks),
          ...opponentObservedPickIds,
        ]),
        label: "Illustrative C9 tags and curated opponent champion roles.",
      };
  const selectClass =
    "touch-target w-full rounded-sm border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-medium normal-case tracking-normal text-ink";

  return (
    <div className="desk-shell min-h-screen w-full">
      <header className="no-print border-b border-line bg-paper/95">
        <nav className="sticky top-0 z-30 border-b border-line bg-paper/95 px-4 py-2 backdrop-blur sm:px-6" aria-label="Workspace">
          <div className="mx-auto flex w-full max-w-[110rem] flex-wrap gap-1">
            {([
              ["draft", "Draft"],
              ["read", "Intelligence"],
              ["players", "Players"],
              ["scenario", "What-if"],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-workspace={id}
                aria-current={id === "draft" ? workspace === "draft" : workspace === "analysis" && deskTab === id ? "page" : undefined}
                onClick={() => {
                  if (id === "draft") setWorkspace("draft");
                  else {
                    setWorkspace("analysis");
                    setDeskTab(id);
                  }
                }}
                className={`touch-target rounded-sm px-3 py-1.5 text-sm font-semibold ${
                  (id === "draft" ? workspace === "draft" : workspace === "analysis" && deskTab === id)
                    ? "bg-cyan text-paper"
                    : "border border-line-strong text-ink"
                }`}
              >
                {label}
              </button>
            ))}
            <p className="ml-auto self-center text-xs text-muted">Game {active.gameIndex}</p>
          </div>
        </nav>
        <div className="mx-auto flex w-full max-w-[110rem] flex-col gap-2 px-4 py-2 sm:px-6 lg:flex-row lg:items-end">
          <div className="min-w-0 lg:mr-auto">
            <p className="eyebrow text-cyan-ink">Cloud9 · Fearless prep</p>
            <h1 className="font-display text-lg font-extrabold tracking-tight text-ink sm:text-xl">
              Fearless Series Desk
            </h1>
          </div>
          <form
            className="grid w-full grid-cols-2 gap-2 lg:w-auto lg:grid-cols-[minmax(9rem,12rem)_minmax(7rem,9rem)_minmax(7rem,9rem)_auto_auto_auto]"
            onSubmit={(e) => e.preventDefault()}
          >
            <label className="flex flex-col gap-0.5 text-[0.68rem] font-semibold uppercase tracking-wider text-faint" htmlFor="opponent">
              Opponent
              <select
                id="opponent"
                name="opponent"
                className={selectClass}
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
            <label className="flex flex-col gap-0.5 text-[0.68rem] font-semibold uppercase tracking-wider text-faint" htmlFor="format">
              Format
              <select
                id="format"
                name="format"
                className={selectClass}
                value={format}
                onChange={(e) => reloadSeries(opponentId, e.target.value as SeriesFormat)}
              >
                <option value="Bo3">Bo3 Fearless</option>
                <option value="Bo5">Bo5 Fearless</option>
              </select>
            </label>
            <label className="flex flex-col gap-0.5 text-[0.68rem] font-semibold uppercase tracking-wider text-faint" htmlFor="patch">
              Scouting patch
              <select
                id="patch"
                name="patch"
                className={selectClass}
                value={patch}
                onChange={(e) => {
                  const value = e.target.value as string | "all";
                  setPatch(value);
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
                onClick={seedBo5Tradeoff}
                className="touch-target w-full rounded-sm border border-cyan/60 bg-cyan/10 px-3 py-1.5 text-sm font-semibold text-ink"
              >
                Explore Game 5 tradeoffs
              </button>
            </div>
            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={seedFlyQuestPlan}
                className="touch-target w-full rounded-sm border border-cyan/60 bg-cyan/10 px-3 py-1.5 text-sm font-semibold text-ink transition-colors hover:bg-cyan/20 active:bg-cyan/30"
              >
                Load sample C9 vs FlyQuest plan
              </button>
            </div>
            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="touch-target w-full rounded-sm bg-cyan px-3 py-1.5 text-sm font-semibold text-paper transition-colors hover:bg-cyan-deep active:bg-cyan-active"
              >
                Print report
              </button>
            </div>
          </form>
        </div>
        <div className="mx-auto flex w-full max-w-[110rem] flex-col gap-1 border-t border-line px-4 py-1.5 text-xs text-muted sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:px-6">
          <p role="status" aria-live="polite" aria-atomic="true" className="min-w-0 sm:flex-1 sm:truncate">
            {loadingScout ? "Loading opponent drafts…" : provenance}
          </p>
          <p className="tabular-nums">
            <span className="text-faint">Sample</span>{" "}
            <span className="text-ink">{loadingScout ? "…" : `${pack.matchCount} ${opponentName} games`}</span>
          </p>
          <p className="tabular-nums">
            <span className="text-faint">Drafting</span>{" "}
            <span className="text-ink">Game {active.gameIndex} / {state.format}</span>
          </p>
          <p className="tabular-nums">
            <span className="text-faint">Spent</span>{" "}
            <span className="text-ink">{state.spentChampions.length}</span>
          </p>
        </div>
      </header>

      {tradeoffDemo ? (
        <section className="desk-decision no-print border-b border-cyan/30 bg-surface-raised px-4 py-3 sm:px-6" aria-label="Game 5 decision">
          <div className="mx-auto flex w-full max-w-[110rem] flex-col gap-1">
            <p className="eyebrow text-cyan-ink">Game 5 exercise · hypothetical pools</p>
            <p className="text-sm text-ink">
              {demoComparison?.mode === "locked"
                ? `Game 1 is locked${demoComparison.game1JunglerId ? ` with ${championName(demoComparison.game1JunglerId)}` : ""}. Game 5 jungle options under the current series: ${demoComparison.jungleOptions.map(championName).join(", ") || "none"}. ${demoComparison.feasible ? `${demoComparison.uniqueAssignments} distinct five-role assignment${demoComparison.uniqueAssignments === 1 ? "" : "s"} remain.` : "The remaining pools cannot cover five roles."}`
                : demoComparison?.mode === "open"
                  ? `${demoComparison.fromCurrentPlan ? "Calculated from the current series plan. " : ""}${state.games[0].plannedPicks.includes(BO5_TRADEOFF_ALTERNATE_ID) ? "Kindred is on the Game 1 board. " : ""}Keep ${championName(BO5_TRADEOFF_CHAMPION_ID)}: Game 1 roles ${demoComparison.keep.c9Composition.status}; Game 5 jungle ${demoComparison.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}. Use ${championName(BO5_TRADEOFF_ALTERNATE_ID)}: Game 1 roles ${demoComparison.alternative.c9Composition.status}; Game 5 jungle ${demoComparison.alternative.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}.`
                  : "Load the exercise to compare the two Game 1 junglers."}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                className="touch-target border border-cyan bg-cyan px-3 py-1.5 text-xs font-semibold text-paper disabled:opacity-40"
                disabled={state.games[0].plannedPicks.includes(BO5_TRADEOFF_ALTERNATE_ID) || Boolean(state.lockedGames?.includes(1))}
                onClick={() => {
                  const pools = bo5TradeoffRolePools();
                  const outcome = applyChampionScenario({
                    state,
                    action: "use-now",
                    championId: BO5_TRADEOFF_ALTERNATE_ID,
                    c9RolePools: pools.c9,
                    opponentRolePools: pools.opponent,
                    poolSource: "illustrative-champion-roles",
                    replacements: { c9: BO5_TRADEOFF_CHAMPION_ID },
                    reserveFuturePicks: true,
                  });
                  if (outcome.applied) commitPlan(outcome.state);
                }}
              >
                {state.games[0].plannedPicks.includes(BO5_TRADEOFF_ALTERNATE_ID) ? "Kindred is already planned" : "Apply Kindred and preserve Sejuani"}
              </button>
              <button
                type="button"
                className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
                disabled={!undoState}
                onClick={() => {
                  if (!undoState) return;
                  setState(undoState);
                  setUndoState(null);
                }}
              >
                Undo last plan change
              </button>
              <button
                type="button"
                className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink"
                onClick={seedBo5Tradeoff}
              >
                Reset exercise
              </button>
            </div>
          </div>
        </section>
      ) : null}

      <main
        id="main-content"
        className="no-print mx-auto grid w-full max-w-[110rem] items-start gap-4 px-4 py-4 sm:px-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(24rem,1fr)]"
      >
        <div className={`min-w-0 space-y-4 ${workspace === "draft" ? "" : "hidden xl:block"}`}>
          <SeriesTree
            key={seriesKey}
            state={state}
            onChange={commitPlan}
            lockContext={{ c9Pools: lockPools.c9, opponentPools: lockPools.opponent }}
            onCompareDecision={() => {
              setWorkspace("analysis");
              setDeskTab("scenario");
            }}
          />
          {tradeoffDemo ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="touch-target rounded-sm border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink" onClick={seedBo5Tradeoff}>
                Reset Game 5 exercise
              </button>
            </div>
          ) : null}

          <details id="pool-stress" className="section-anchor rounded-md border border-line bg-surface-raised px-3 py-2">
            <summary className="touch-target cursor-pointer text-sm font-semibold text-ink">
              Pool tags for Game {active.gameIndex} C9 picks <span className="font-normal text-faint">· {tradeoffDemo ? "exercise pools, not roster data" : "illustrative, not roster data"}</span>
            </summary>
            <div className="pt-2">
              <PoolStress plannedPicks={active.plannedPicks} />
            </div>
          </details>
        </div>

        <aside className={`min-w-0 xl:sticky xl:top-[7.25rem] xl:max-h-[calc(100vh-8rem)] xl:overflow-y-auto xl:pr-1 [scrollbar-width:thin] ${workspace === "analysis" ? "" : "hidden xl:block"}`} aria-label="Scouting and scenarios">
          <div role="tablist" aria-label="Analysis views" className="mb-3 grid grid-cols-4 gap-1 rounded-md border border-line bg-surface-sunken p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`desk-tab-${tab.id}`}
                aria-selected={deskTab === tab.id}
                aria-controls={`desk-panel-${tab.id}`}
                onClick={() => setDeskTab(tab.id)}
                className={`touch-target rounded-sm px-2 py-1.5 text-xs font-semibold transition-colors ${
                  deskTab === tab.id ? "bg-surface-raised text-ink shadow-[inset_0_-2px_0_var(--cyan)]" : "text-muted hover:bg-surface-raised hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div role="tabpanel" id="desk-panel-read" aria-labelledby="desk-tab-read" hidden={deskTab !== "read"}>
            <RightNowPanel
              state={state}
              evidence={snapshot?.recommendationEvidence}
              modelConfig={snapshot?.recommendationModelConfig}
              patchFilter={patch}
              backtestSummary={snapshot?.backtestSummary}
              loading={loadingScout || snapshot?.opponentId !== opponentId}
            />
          </div>
          <div role="tabpanel" id="desk-panel-players" aria-labelledby="desk-tab-players" hidden={deskTab !== "players"}>
            <PlayerScoutPanel
              intelligence={snapshot?.playerIntelligence}
              patch={patch}
              opponentName={opponentName}
              state={state}
            />
          </div>
          <div role="tabpanel" id="desk-panel-scenario" aria-labelledby="desk-tab-scenario" hidden={deskTab !== "scenario"}>
            <ScenarioSimulator
              key={seriesKey}
              state={state}
              onApply={commitPlan}
              onUndo={() => {
                if (!undoState) return;
                setState(undoState);
                setUndoState(null);
              }}
              canUndo={undoState !== null}
              intelligence={snapshot?.playerIntelligence}
              patch={patch}
              opponentObservedPickIds={opponentObservedPickIds}
              opponentName={opponentName}
              reserveFutureByDefault={tradeoffDemo}
              demoChampionId={tradeoffDemo ? BO5_TRADEOFF_CHAMPION_ID : undefined}
              demoReplacementId={tradeoffDemo ? BO5_TRADEOFF_CHAMPION_ID : undefined}
              demoAlternateId={tradeoffDemo ? BO5_TRADEOFF_ALTERNATE_ID : undefined}
              demoRolePools={tradeoffDemo ? bo5TradeoffRolePools() : undefined}
              forceIllustrativePools={tradeoffDemo}
            />
          </div>
          <div role="tabpanel" id="desk-panel-tendencies" aria-labelledby="desk-tab-tendencies" hidden={deskTab !== "tendencies"} className="space-y-8">
            <div id="tendencies">
              <TendencyPanel pack={pack} loading={loadingScout} />
            </div>
            <WinImpactPanel impact={impact} opponentName={opponentName} loading={loadingScout} />
            <SelfScoutPanel opponentName={opponentName} scout={scout} loading={loadingScout} />
          </div>
        </aside>
      </main>

      <div className="mx-auto w-full max-w-[110rem] px-4 pb-16 sm:px-6">
        <OnePager
          state={state}
          pack={pack}
          impact={impact}
          scout={scout}
          provenance={provenance}
          scope={snapshot?.scope ?? ""}
          patchFilter={patch}
          playerIntelligence={snapshot?.playerIntelligence}
          exercisePools={tradeoffDemo}
        />
      </div>
    </div>
  );
}
