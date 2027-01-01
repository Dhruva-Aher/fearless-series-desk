"use client";

import { useEffect, useMemo, useState } from "react";
import { OPPONENTS } from "@/lib/data/opponents";
import {
  BO5_TRADEOFF_ALTERNATE_ID,
  BO5_TRADEOFF_CHAMPION_ID,
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
  createFlyQuestDemoPlan,
  createReserveResiliencePlan,
  reserveResilienceRolePools,
  completeGame5Composition,
} from "@/lib/data/demo-plan";
import { RIOT_LEGAL_BOILERPLATE } from "@/lib/data/ddragon";
import { compareTradeoffFromState, formatGame5Outlook } from "@/lib/data/tradeoff-comparison";
import { comparePatchesDescending } from "@/lib/data/patches";
import { registerChampionNames } from "@/lib/data/champions";
import { emptyScoutSummary, PUBLIC_SUPPRESSED_MESSAGE, type ScoutSnapshotApiPayload } from "@/lib/data/scout-snapshot";
import { recommendWithModel } from "@/lib/analytics/models";
import { championRestriction, createEmptySeries, hasPlanContent } from "@/lib/fearless/engine";
import { applyChampionSelection } from "@/lib/fearless/actions";
import { applyChampionScenario, championRolePools, illustrativeC9RolePools } from "@/lib/scenario/simulate";
import { rolePoolsCoverAllRoles } from "@/lib/scenario/feasibility";
import { establishedPicks } from "@/lib/coaching/preparation";
import { describeReadiness, effectivePools } from "@/lib/coaching/readiness";
import { useReadiness } from "@/lib/coaching/use-readiness";
import { ReadinessNote } from "./ReadinessNote";
import { championName } from "@/lib/data/champions";
import type { SeriesFormat, SeriesState } from "@/lib/types";
import { DemoGuide } from "./DemoGuide";
import { OnePager } from "./OnePager";
import { PlayerScoutPanel } from "./PlayerScoutPanel";
import { PoolStress } from "./PoolStress";
import { selectCoachingDecision } from "@/lib/coaching/decision";
import { stressTestPlan } from "@/lib/strategy/stress";
import { PrepOverview } from "./PrepOverview";
import { RightNowPanel } from "./RightNowPanel";
import { ScenarioSimulator } from "./ScenarioSimulator";
import { SelfScoutPanel } from "./SelfScoutPanel";
import { SeriesTree } from "./SeriesTree";
import { SeriesStressPanel } from "./SeriesStressPanel";
import { ResilienceComparisonCard } from "./ResilienceComparisonCard";
import { HistoricalReplayPanel } from "./HistoricalReplayPanel";
import { LocalScopePanel } from "./LocalScopePanel";
import { PublicBaselinePanel } from "./PublicBaselinePanel";
import { TendencyPanel } from "./TendencyPanel";
import { WinImpactPanel } from "./WinImpactPanel";

type Workspace = "overview" | "scouting" | "draft" | "players" | "scenario" | "report";

const WORKSPACES: Array<{ id: Workspace; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "scouting", label: "Scouting" },
  { id: "draft", label: "Draft" },
  { id: "players", label: "Players" },
  { id: "scenario", label: "What-if" },
  { id: "report", label: "Report" },
];

export function SeriesDesk() {
  const [opponentId, setOpponentId] = useState(OPPONENTS[0].id);
  const [format, setFormat] = useState<SeriesFormat>("Bo3");
  const [patch, setPatch] = useState<string | "all">("all");
  const [snapshot, setSnapshot] = useState<ScoutSnapshotApiPayload | null>(null);
  const [provenance, setProvenance] = useState("Loading official GRID aggregate snapshot…");
  const [loadingScout, setLoadingScout] = useState(true);
  const [opponentSuppressed, setOpponentSuppressed] = useState(false);
  const [seriesKey, setSeriesKey] = useState(0);
  const [workspace, setWorkspace] = useState<Workspace>("overview");
  const [visitedWorkspaces, setVisitedWorkspaces] = useState<ReadonlySet<Workspace>>(
    () => new Set<Workspace>(["overview"]),
  );
  const openWorkspace = (next: Workspace) => {
    setWorkspace(next);
    setVisitedWorkspaces((prev) => {
      if (prev.has(next)) return prev;
      const updated = new Set(prev);
      updated.add(next);
      return updated;
    });
  };
  const [tradeoffDemo, setTradeoffDemo] = useState(false);
  const [resilienceDemo, setResilienceDemo] = useState(false);
  const [stressBudget, setStressBudget] = useState<0 | 1 | 2>(1);
  const [undoState, setUndoState] = useState<SeriesState | null>(null);
  const [scenarioOrigin, setScenarioOrigin] = useState<SeriesState | null>(null);
  const [focusChampionId, setFocusChampionId] = useState<string | undefined>();
  const [controlsOpen, setControlsOpen] = useState(false);
  const [completionNote, setCompletionNote] = useState<string | null>(null);
  const [state, setState] = useState<SeriesState>(() =>
    createEmptySeries({
      format: "Bo3",
      opponentId: OPPONENTS[0].id,
      patch: "15.22",
    }),
  );

  useEffect(() => {
    if (!controlsOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setControlsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [controlsOpen]);

  useEffect(() => {
    let cancelled = false;
    setSnapshot(null);
    setOpponentSuppressed(false);
    setLoadingScout(true);
    setProvenance("Loading official GRID aggregate snapshot…");
    fetch(`/api/scout?opponent=${encodeURIComponent(opponentId)}`)
      .then(async (res) => {
        if (res.status === 404) {
          return { suppressed: true as const };
        }
        if (!res.ok) throw new Error(`Scout request failed (${res.status})`);
        return { suppressed: false as const, payload: await res.json() as ScoutSnapshotApiPayload };
      })
      .then((result) => {
        if (cancelled) return;
        if (result.suppressed) {
          setSnapshot(null);
          setOpponentSuppressed(true);
          setProvenance(PUBLIC_SUPPRESSED_MESSAGE);
          setPatch("all");
          setState((s) => ({ ...s, opponentId }));
          return;
        }
        const { payload } = result;
        if (payload.opponentId !== opponentId || !payload.summaries.all) {
          throw new Error("Aggregate snapshot response does not match the selected opponent.");
        }
        setOpponentSuppressed(false);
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
  const selectedPatchSuppressed =
    !loadingScout && snapshot !== null && patch !== "all" && !snapshot.summaries[patch];
  const scopeSuppressedMessage = opponentSuppressed || selectedPatchSuppressed
    ? PUBLIC_SUPPRESSED_MESSAGE
    : undefined;
  const summary =
    opponentSuppressed || selectedPatchSuppressed
      ? emptyScoutSummary(opponentId, patch)
      : (snapshot?.summaries[patch] ??
        snapshot?.summaries.all ??
        emptyScoutSummary(opponentId, patch));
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
    setResilienceDemo(false);
    setUndoState(null);
    setScenarioOrigin(null);
    setCompletionNote(null);
    setFocusChampionId(undefined);
    openWorkspace("overview");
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
    setResilienceDemo(false);
    setUndoState(null);
    setScenarioOrigin(null);
    setCompletionNote(null);
    openWorkspace("draft");
  }

  function seedBo5Tradeoff() {
    if (!confirmReplacePlan("Loading the Game 5 tradeoff exercise")) return;
    setSeriesKey((key) => key + 1);
    setOpponentId("fly");
    setFormat("Bo5");
    setPatch("all");
    openWorkspace("overview");
    const next = createBo5TradeoffPlan();
    setState(next);
    setScenarioOrigin(next);
    setTradeoffDemo(true);
    setResilienceDemo(false);
    setUndoState(null);
    setCompletionNote(null);
    setFocusChampionId(BO5_TRADEOFF_CHAMPION_ID);
  }

  function seedResilienceDemo() {
    if (!confirmReplacePlan("Loading the Team Liquid resilience repair exercise")) return;
    setSeriesKey((key) => key + 1);
    setOpponentId("tl");
    setFormat("Bo5");
    setPatch("all");
    setStressBudget(1);
    openWorkspace("overview");
    coach.setAssumed([]);
    const next = createReserveResiliencePlan(undefined, "tl");
    setState(next);
    setScenarioOrigin(next);
    setTradeoffDemo(false);
    setResilienceDemo(true);
    setUndoState(null);
    setCompletionNote(null);
    setFocusChampionId(undefined);
  }

  function commitPlan(next: SeriesState) {
    setUndoState(state);
    setState(next);
  }

  function compareChampion(championId: string) {
    setFocusChampionId(championId);
    openWorkspace("scenario");
  }

  const opponentObservedPickIds = useMemo(
    () => pack.topPicks.map((row) => row.championId),
    [pack.topPicks],
  );
  const demoComparison = useMemo(
    () => (tradeoffDemo ? compareTradeoffFromState(state) : null),
    [tradeoffDemo, state],
  );
  const exerciseCall = !demoComparison
    ? undefined
    : demoComparison.mode === "locked"
      ? formatGame5Outlook(demoComparison)
      : state.games[0].plannedPicks.includes(BO5_TRADEOFF_ALTERNATE_ID)
        ? `Kindred is planned in Game 1. Game 5 jungle if this plan holds: ${demoComparison.alternative.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}. Keeping Sejuani leaves Game 5 jungle ${demoComparison.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}.`
        : `Keep Sejuani or use Kindred. Game 5 jungle if Sejuani stays: ${demoComparison.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}. Game 5 jungle if Kindred is used: ${demoComparison.alternative.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}.`;
  const configuredLockPools = useMemo(() => {
    if (resilienceDemo) return reserveResilienceRolePools();
    if (tradeoffDemo) return bo5TradeoffRolePools();
    const observedOpponent = championRolePools([
      ...state.games.flatMap((game) => game.opponentPicks),
      ...opponentObservedPickIds,
    ]);
    return {
      c9: illustrativeC9RolePools(),
      opponent: rolePoolsCoverAllRoles(observedOpponent) ? observedOpponent : null,
      label: "Illustrative C9 tags. Opponent roles stay unknown unless every role has observed evidence.",
    };
  }, [resilienceDemo, tradeoffDemo, state.games, opponentObservedPickIds]);
  const configuredPools = useMemo(
    () => ({ c9: configuredLockPools.c9, opponent: configuredLockPools.opponent }),
    [configuredLockPools],
  );
  // The coach's answers restrict every view that plans with these pools, not only the card.
  const coach = useReadiness(configuredPools.c9);
  const lockPools = useMemo(() => {
    if (Object.keys(coach.record).length === 0) return configuredLockPools;
    const established = establishedPicks(scenarioOrigin ?? state, state);
    return {
      ...configuredLockPools,
      c9: effectivePools(configuredLockPools.c9, coach.record, new Set(coach.assumed), established),
    };
  }, [configuredLockPools, coach.record, coach.assumed, scenarioOrigin, state]);
  const readinessNote = describeReadiness(coach.record, coach.assumed);
  const stressPools = useMemo(() => ({ c9: lockPools.c9, opponent: lockPools.opponent }), [lockPools]);
  const stressResult = useMemo(() => stressTestPlan(state, stressPools, stressBudget), [state, stressPools, stressBudget]);
  const selectClass =
    "touch-target w-full rounded-sm border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-medium normal-case tracking-normal text-ink";
  const patchLabel = patch === "all" ? "All patches" : `Patch ${patch}`;
  const lockedCount = state.lockedGames?.length ?? 0;
  const modelConfig = snapshot?.recommendationModelConfig;
  const evidence = snapshot?.recommendationEvidence;
  const rankingsReady = !loadingScout && snapshot?.opponentId === opponentId && evidence && modelConfig;
  const pickRanking = useMemo(
    () => (rankingsReady ? recommendWithModel(evidence, state, "pick", modelConfig, patch) : null),
    [rankingsReady, evidence, state, modelConfig, patch],
  );
  const banRanking = useMemo(
    () => (rankingsReady ? recommendWithModel(evidence, state, "ban", modelConfig, patch) : null),
    [rankingsReady, evidence, state, modelConfig, patch],
  );
  const decision = selectCoachingDecision({
    state,
    opponentName,
    pack,
    patchLabel,
    exercisePools: tradeoffDemo ? bo5TradeoffRolePools() : null,
    rankingsReady: Boolean(rankingsReady),
  });

  function runDecision() {
    if (decision.destination === "scenario" && decision.championId) {
      compareChampion(decision.championId);
      return;
    }
    openWorkspace(decision.destination);
  }

  return (
    <div className="desk-shell flex min-h-screen w-full flex-col">
      <header className="no-print border-b border-line bg-paper">
        <div className="mx-auto flex w-full max-w-[110rem] flex-col gap-2 px-4 py-1.5 sm:px-6 xl:flex-row xl:items-center">
          <div className="min-w-0 xl:mr-auto">
            <p className="eyebrow hidden text-cyan-ink sm:block">Cloud9 coaching workstation</p>
            <h1 className="text-base font-semibold tracking-tight text-ink">
              Fearless Series Desk
            </h1>
            <p className="text-xs text-muted">
              C9 vs {opponentName} · {state.format} · Game {active.gameIndex} · {patchLabel}
              {tradeoffDemo ? " · Game 5 exercise" : ""}
            </p>
          </div>
          <button
            type="button"
            className="touch-target border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink xl:hidden"
            aria-expanded={controlsOpen}
            aria-controls="series-controls"
            onClick={() => setControlsOpen((open) => !open)}
          >
            {controlsOpen ? "Hide series controls" : "Series controls"}
          </button>
          <form
            id="series-controls"
            className={`${controlsOpen ? "grid" : "hidden"} w-full grid-cols-2 gap-2 xl:grid xl:w-auto xl:grid-cols-[minmax(8.5rem,11rem)_minmax(6.5rem,8.5rem)_minmax(6.5rem,8.5rem)_auto_auto_auto_auto]`}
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
                disabled={opponentSuppressed}
                onChange={(e) => {
                  const value = e.target.value as string | "all";
                  setPatch(value);
                }}
              >
                <option value="all">
                  {opponentSuppressed ? PUBLIC_SUPPRESSED_MESSAGE : "All patches"}
                </option>
                {patches.map((p) => (
                  <option key={p} value={p}>
                    Patch {p}
                  </option>
                ))}
                {!opponentSuppressed && patches.length === 0 ? (
                  <option value="__suppressed__" disabled>
                    {PUBLIC_SUPPRESSED_MESSAGE} (individual patches)
                  </option>
                ) : null}
              </select>
            </label>
            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={seedBo5Tradeoff}
                className="touch-target w-full bg-cyan px-3 py-1.5 text-sm font-semibold text-paper"
              >
                Explore Game 5 tradeoffs
              </button>
            </div>
            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={seedResilienceDemo}
                className="touch-target w-full border border-cyan bg-cyan/10 px-3 py-1.5 text-sm font-semibold text-cyan-ink"
              >
                Compare resilience repair (TL)
              </button>
            </div>
            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={seedFlyQuestPlan}
                className="touch-target w-full border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink"
              >
                Load sample C9 vs FlyQuest plan
              </button>
            </div>
            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={() => {
                  openWorkspace("report");
                  window.print();
                }}
                className="touch-target w-full border border-line-strong px-3 py-1.5 text-sm font-semibold text-ink"
              >
                Print report
              </button>
            </div>
          </form>
        </div>
        <nav className="border-t border-line px-4 py-1.5 sm:px-6" aria-label="Coaching workflow">
          <div className="mx-auto flex w-full min-w-0 max-w-[110rem] flex-wrap gap-1">
            {WORKSPACES.map((item) => (
              <button
                key={item.id}
                type="button"
                data-workspace={item.id}
                aria-current={workspace === item.id ? "page" : undefined}
                onClick={() => openWorkspace(item.id)}
                className={`touch-target shrink-0 px-1.5 py-1.5 text-[0.7rem] font-semibold sm:px-2 sm:text-sm ${
                  workspace === item.id ? "bg-cyan text-paper" : "text-ink hover:bg-surface-raised"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </nav>
        <p className="mx-auto w-full max-w-[110rem] px-4 pt-2 text-xs text-muted sm:px-6">
          Current call: {tradeoffDemo && exerciseCall ? exerciseCall : decision.headline}
        </p>
        <div className="mx-auto hidden w-full max-w-[110rem] flex-col gap-1 border-t border-line px-4 py-1.5 text-xs text-muted sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:px-6">
          <p role="status" aria-live="polite" aria-atomic="true" className="hidden min-w-0 sm:block sm:flex-1">
            {loadingScout ? "Loading opponent drafts…" : provenance}
          </p>
          <p className="tabular-nums">
            <span className="text-faint">Sample</span>{" "}
            <span className="text-ink">{loadingScout ? "…" : `${pack.matchCount} ${opponentName} games`}</span>
          </p>
          <p className="tabular-nums">
            <span className="text-faint">Locked</span>{" "}
            <span className="text-ink">{lockedCount}/{state.games.length}</span>
          </p>
          <p className="tabular-nums">
            <span className="text-faint">Spent</span>{" "}
            <span className="text-ink">{state.spentChampions.length}</span>
          </p>
        </div>
      </header>

      {resilienceDemo && scenarioOrigin ? (
        <div className="no-print mx-auto flex w-full max-w-[110rem] flex-col gap-2 px-4 py-2 sm:px-6">
          <ResilienceComparisonCard
            key={seriesKey}
            state={state}
            baselineState={scenarioOrigin}
            pools={configuredPools}
            coach={coach}
            budget={stressBudget}
            opponentName={opponentName}
            opponentTendencies={pack ? { topBans: pack.topBans, topPicks: pack.topPicks } : undefined}
            evidenceLoading={loadingScout}
            onApply={commitPlan}
            onUndo={() => {
              if (!undoState) return;
              coach.setAssumed([]);
              setState(undoState);
              setUndoState(null);
              setCompletionNote(null);
            }}
            canUndo={undoState !== null}
            onReset={seedResilienceDemo}
          />
        </div>
      ) : null}

      {tradeoffDemo ? (
        <div className="no-print mx-auto flex w-full max-w-[110rem] flex-col gap-2 px-4 py-2 sm:px-6">
          <section className="desk-decision border border-cyan/30 bg-surface-raised px-3 py-2" aria-label="Game 5 decision">
            <p className="eyebrow text-cyan-ink">Game 5 exercise · hypothetical pools</p>
            <p className="text-sm text-ink">
              {demoComparison?.mode === "locked"
                ? `Game 1 is locked${demoComparison.game1JunglerId ? ` with ${championName(demoComparison.game1JunglerId)}` : ""}. ${formatGame5Outlook(demoComparison)}`
                : demoComparison?.mode === "open"
                  ? `${demoComparison.fromCurrentPlan ? "Calculated from the current series plan. " : ""}Keep ${championName(BO5_TRADEOFF_CHAMPION_ID)}: Game 1 roles ${demoComparison.keep.c9Composition.status}; Game 5 jungle ${demoComparison.keep.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}. Use ${championName(BO5_TRADEOFF_ALTERNATE_ID)}: Game 1 roles ${demoComparison.alternative.c9Composition.status}; Game 5 jungle ${demoComparison.alternative.terminalResilience?.roles.find((role) => role.role === "jungle")?.options.map(championName).join(", ") || "none"}.`
                  : "Load the exercise to compare the two Game 1 junglers."}
            </p>
            {demoComparison?.mode === "open" ? (
              <p className="mt-1 text-xs text-muted">
                Hypothetical contest: Kindred stays available to the opponent only if Game 1 keeps Sejuani.
              </p>
            ) : null}
            {completionNote ? <p className="mt-1 text-xs text-muted" role="status">{completionNote}</p> : null}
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
                  coach.setAssumed([]);
                  setState(undoState);
                  setUndoState(null);
                  setCompletionNote(null);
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
              {state.activeGameIndex === 5 && !state.lockedGames?.includes(5) ? (
                <button
                  type="button"
                  className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink"
                  onClick={() => {
                    const outcome = completeGame5Composition(state);
                    if (outcome.status === "completed") commitPlan(outcome.state);
                    setCompletionNote(outcome.explanation);
                    openWorkspace("draft");
                  }}
                >
                  Complete remaining roles
                </button>
              ) : null}
              {state.activeGameIndex === 5 && !state.lockedGames?.includes(5) ? (
                <button
                  type="button"
                  className="touch-target border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
                  disabled={championRestriction(state, 5, "opponentPicks", "graves").kind !== "available"}
                  title={championRestriction(state, 5, "opponentPicks", "graves").kind === "available"
                    ? "Record that the opponent selected Graves"
                    : "Graves cannot be selected by the opponent in the current Game 5 state"}
                  onClick={() => {
                    const result = applyChampionSelection(state, 5, "opponentPicks", "graves");
                    if (!result.changed) {
                      setCompletionNote(result.explanation);
                      return;
                    }
                    commitPlan(result.state);
                    setCompletionNote("The opponent took Graves. Existing C9 selections were left unchanged.");
                    openWorkspace("draft");
                  }}
                >
                  Opponent takes Graves
                </button>
              ) : null}
            </div>
          </section>
          <DemoGuide
            state={state}
            appliedKindred={state.games[0].plannedPicks.includes(BO5_TRADEOFF_ALTERNATE_ID)}
            onExit={() => {
              setTradeoffDemo(false);
              openWorkspace("overview");
            }}
            onOpenOverview={() => openWorkspace("overview")}
            onOpenScouting={() => openWorkspace("scouting")}
            onOpenWhatIf={() => openWorkspace("scenario")}
            onOpenDraft={() => openWorkspace("draft")}
            onOpenReport={() => openWorkspace("report")}
          />
        </div>
      ) : null}

      <main id="main-content" tabIndex={-1} className="no-print mx-auto w-full max-w-[110rem] flex-1 px-4 py-3 sm:px-6">
        <div hidden={workspace !== "overview"} className="space-y-3">
          <PrepOverview
            opponentName={opponentName}
            format={state.format}
            state={state}
            patchLabel={patchLabel}
            provenance={provenance}
            pack={pack}
            loading={loadingScout || (!opponentSuppressed && snapshot?.opponentId !== opponentId)}
            suppressedMessage={scopeSuppressedMessage}
            pickRanking={pickRanking}
            banRanking={banRanking}
            decision={decision}
            onDecision={tradeoffDemo ? () => openWorkspace("draft") : runDecision}
            onExploreTradeoff={seedBo5Tradeoff}
            onExploreRepair={resilienceDemo ? undefined : seedResilienceDemo}
            onOpenStress={() => {
              openWorkspace("overview");
              document.getElementById("stress-heading")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            onOpenDraft={() => openWorkspace("draft")}
            onOpenScouting={() => openWorkspace("scouting")}
            onOpenPlayers={() => openWorkspace("players")}
            onCompareChampion={compareChampion}
            rolePools={tradeoffDemo ? lockPools.c9 : undefined}
            exerciseActive={tradeoffDemo}
            exerciseOutlook={exerciseCall}
          />
          <ReadinessNote text={readinessNote} />
          <SeriesStressPanel
            state={state}
            pools={stressPools}
            result={stressResult}
            hypothetical={tradeoffDemo}
            opponentTendencies={pack ? { topBans: pack.topBans, topPicks: pack.topPicks } : undefined}
            onApply={commitPlan}
            canUndo={undoState !== null}
            canRestore={scenarioOrigin !== null}
            budget={stressBudget}
            onBudgetChange={setStressBudget}
            onRestore={() => {
              if (!scenarioOrigin) return;
              coach.setAssumed([]);
              setState(scenarioOrigin);
              setUndoState(null);
              setCompletionNote(null);
            }}
            onUndo={() => {
              if (!undoState) return;
              coach.setAssumed([]);
              setState(undoState);
              setUndoState(null);
              setCompletionNote(null);
            }}
          />
        </div>

        <div hidden={workspace !== "draft"} className="space-y-4">
          <ReadinessNote text={readinessNote} />
          <SeriesTree
            key={seriesKey}
            state={state}
            onChange={commitPlan}
            lockContext={{ c9Pools: lockPools.c9, opponentPools: lockPools.opponent }}
            onCompareDecision={() => openWorkspace("scenario")}
          />
          <details id="pool-stress" className="section-anchor border border-line bg-surface-raised px-3 py-2">
            <summary className="touch-target cursor-pointer text-sm font-semibold text-ink">
              Pool tags for Game {active.gameIndex} C9 picks <span className="font-normal text-faint">· {tradeoffDemo ? "exercise pools, not roster data" : "illustrative, not roster data"}</span>
            </summary>
            <div className="pt-2">
              <PoolStress plannedPicks={active.plannedPicks} exercisePools={tradeoffDemo ? lockPools.c9 : undefined} />
            </div>
          </details>
        </div>

        <div hidden={workspace !== "scouting"} className="space-y-6">
          {visitedWorkspaces.has("scouting") ? (
            <>
              <LocalScopePanel opponentId={opponentId} opponentName={opponentName} />
              <PublicBaselinePanel
                opponentName={opponentName}
                evidence={snapshot?.opponentId === opponentId ? snapshot.recommendationEvidence : null}
                suppressedMessage={scopeSuppressedMessage}
              />
            </>
          ) : null}
          <RightNowPanel
            state={state}
            evidence={snapshot?.recommendationEvidence}
            modelConfig={snapshot?.recommendationModelConfig}
            patchFilter={patch}
            backtestSummary={snapshot?.backtestSummary}
            loading={loadingScout || (!opponentSuppressed && snapshot?.opponentId !== opponentId)}
            suppressedMessage={scopeSuppressedMessage}
            onCompareChampion={compareChampion}
          />
          {visitedWorkspaces.has("scouting") ? (
            <>
              <TendencyPanel pack={pack} loading={loadingScout} suppressedMessage={scopeSuppressedMessage} />
              <WinImpactPanel impact={impact} opponentName={opponentName} loading={loadingScout} suppressedMessage={scopeSuppressedMessage} />
              <SelfScoutPanel opponentName={opponentName} scout={scout} loading={loadingScout} suppressedMessage={scopeSuppressedMessage} />
              <HistoricalReplayPanel />
            </>
          ) : null}
        </div>

        <div hidden={workspace !== "players"}>
          {visitedWorkspaces.has("players") ? (
            <PlayerScoutPanel
              intelligence={snapshot?.playerIntelligence}
              patch={patch}
              opponentName={opponentName}
              state={state}
            />
          ) : null}
        </div>

        <div hidden={workspace !== "scenario"}>
          {visitedWorkspaces.has("scenario") ? (
            <ScenarioSimulator
              key={`${seriesKey}-${focusChampionId ?? "none"}`}
              state={state}
              onApply={commitPlan}
              onUndo={() => {
                if (!undoState) return;
                coach.setAssumed([]);
                setState(undoState);
                setUndoState(null);
                setCompletionNote(null);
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
              focusChampionId={focusChampionId}
            />
          ) : null}
        </div>

        <div hidden={workspace !== "report"}>
          {visitedWorkspaces.has("report") ? (
            <OnePager
              state={state}
              pack={pack}
              impact={impact}
              scout={scout}
              provenance={provenance}
              scope={snapshot?.scope ?? ""}
              patchFilter={patch}
              suppressedMessage={scopeSuppressedMessage}
              playerIntelligence={snapshot?.playerIntelligence}
              exercisePools={tradeoffDemo}
              stressPools={stressPools}
              stressBudget={stressBudget}
              stressResult={stressResult}
              readinessNote={readinessNote}
              recommendation={tradeoffDemo && exerciseCall ? exerciseCall : decision.headline}
              recommendationDetail={tradeoffDemo ? "Hypothetical Game 5 exercise. Survival counts are not win probabilities." : decision.explanation}
            />
          ) : null}
        </div>
      </main>

      <div className="print-report">
        <OnePager
          state={state}
          pack={pack}
          impact={impact}
          scout={scout}
          provenance={provenance}
          scope={snapshot?.scope ?? ""}
          patchFilter={patch}
          suppressedMessage={scopeSuppressedMessage}
          playerIntelligence={snapshot?.playerIntelligence}
          exercisePools={tradeoffDemo}
          stressPools={stressPools}
          stressBudget={stressBudget}
          stressResult={stressResult}
          readinessNote={readinessNote}
          recommendation={tradeoffDemo && exerciseCall ? exerciseCall : decision.headline}
          recommendationDetail={tradeoffDemo ? "Hypothetical Game 5 exercise. Survival counts are not win probabilities." : decision.explanation}
          sheetId="series-one-pager-print"
        />
      </div>

      <footer className="no-print mx-auto w-full max-w-[110rem] px-4 pb-8 text-xs leading-relaxed text-faint sm:px-6">
        <p>{RIOT_LEGAL_BOILERPLATE}</p>
        <p className="mt-1">Champion portraits are Riot Data Dragon square assets, version 16.24.1, cached locally for this desk.</p>
      </footer>
    </div>
  );
}
