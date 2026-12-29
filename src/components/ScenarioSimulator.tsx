"use client";

import { useEffect, useMemo, useState } from "react";
import { championName } from "@/lib/data/champions";
import { isGameLocked } from "@/lib/fearless/locks";
import type { PlayerIntelligence } from "@/lib/insights/players";
import {
  clearCoachRolePools,
  formatCoachPoolText,
  loadCoachRolePools,
  parseCoachPoolText,
  saveCoachRolePools,
} from "@/lib/scenario/coach-pools";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import {
  applyChampionScenario,
  championRolePools,
  illustrativeC9RolePools,
  naiveRoleOptionCount,
  observedRolePoolsFromProfiles,
  simulateChampionScenario,
  type ScenarioAction,
  type ScenarioPoolSource,
  type ScenarioResult,
} from "@/lib/scenario/simulate";
import type { CompetitiveRole, SeriesState } from "@/lib/types";
import { CHAMPIONS } from "@/lib/data/champions";
import { championAvailability } from "@/lib/fearless/availability";
import { TradeoffBrief } from "./TradeoffBrief";

const ACTIONS: Array<{ id: ScenarioAction; label: string; short: string }> = [
  { id: "use-now", label: "C9 picks it now", short: "Use now" },
  { id: "preserve", label: "Neither side picks it now", short: "Preserve" },
  { id: "opponent-takes", label: "Opponent picks it now", short: "They take it" },
  { id: "ban", label: "Banned this game", short: "Ban" },
];

const ROLE_LABEL: Record<CompetitiveRole, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

const SOURCE_LABEL: Record<ScenarioPoolSource, string> = {
  "grid-player-observed": "GRID · latest lineup",
  "coach-entered": "Coach-entered",
  "illustrative-champion-roles": "Illustrative (not roster)",
};

function delta(value: number, base: number) {
  const diff = value - base;
  if (diff === 0) return <span className="text-faint">±0</span>;
  return (
    <span className={diff < 0 ? "font-semibold text-danger" : "font-semibold text-ok"}>
      {diff > 0 ? `+${diff}` : diff}
    </span>
  );
}

function ScenarioColumnHeader({ result, label }: { result: ScenarioResult; label: string }) {
  return (
    <th scope="col" className="min-w-28 px-2 py-2 text-left align-bottom font-semibold text-ink">
      <span className="block">{label}</span>
      {!result.possible ? (
        <span className="block text-[0.68rem] font-normal text-danger">{result.reason}</span>
      ) : result.note ? (
        <span className="block text-[0.68rem] font-normal text-warn">Comparison only</span>
      ) : null}
    </th>
  );
}

export function ScenarioSimulator({
  state,
  onApply,
  intelligence,
  patch,
  opponentObservedPickIds,
  opponentName,
  reserveFutureByDefault = false,
  demoChampionId,
  demoReplacementId,
  demoAlternateId,
  demoRolePools,
  forceIllustrativePools = false,
  focusChampionId,
  onUndo,
  canUndo = false,
}: {
  state: SeriesState;
  onApply: (next: SeriesState) => void;
  intelligence?: PlayerIntelligence;
  patch: string | "all";
  opponentObservedPickIds: string[];
  opponentName: string;
  reserveFutureByDefault?: boolean;
  demoChampionId?: string;
  demoReplacementId?: string;
  demoAlternateId?: string;
  demoRolePools?: { c9: RolePools; opponent: RolePools; label: string };
  forceIllustrativePools?: boolean;
  focusChampionId?: string;
  onUndo?: () => void;
  canUndo?: boolean;
}) {
  const active = state.games.find((game) => game.gameIndex === state.activeGameIndex)!;
  const locked = isGameLocked(state, active.gameIndex);
  const [coachPools, setCoachPools] = useState<RolePools | null>(null);
  const [storageNote, setStorageNote] = useState<string | null>(null);
  useEffect(() => {
    // Browser-only storage; read after mount so server and client markup match.
    setCoachPools(loadCoachRolePools(window.localStorage));
  }, []);

  const [minimumGames, setMinimumGames] = useState(1);
  const scope = intelligence ? intelligence.byPatch[patch] ?? intelligence.byPatch.all : undefined;
  const observedC9 = useMemo(
    () => (scope ? observedRolePoolsFromProfiles(scope.c9Players, minimumGames) : null),
    [scope, minimumGames],
  );
  const observedOpponent = useMemo(
    () => (scope ? observedRolePoolsFromProfiles(scope.opponentPlayers, minimumGames) : null),
    [scope, minimumGames],
  );
  const hasObserved = Boolean(scope && scope.c9Players.some((profile) => profile.currentRoster === true));

  const availableSources: ScenarioPoolSource[] = [
    ...(hasObserved ? (["grid-player-observed"] as const) : []),
    ...(coachPools ? (["coach-entered"] as const) : []),
    "illustrative-champion-roles",
  ];
  const [preferredSource, setPreferredSource] = useState<ScenarioPoolSource | null>(
    forceIllustrativePools ? "illustrative-champion-roles" : null,
  );
  const poolSource = preferredSource && availableSources.includes(preferredSource)
    ? preferredSource
    : availableSources[0];

  const c9RolePools = useMemo<RolePools>(() => {
    if (demoRolePools) return demoRolePools.c9;
    if (poolSource === "grid-player-observed" && observedC9) return observedC9;
    if (poolSource === "coach-entered" && coachPools) return coachPools;
    return illustrativeC9RolePools();
  }, [demoRolePools, poolSource, observedC9, coachPools]);
  const opponentRolePools = useMemo<RolePools | null>(() => {
    if (demoRolePools) return demoRolePools.opponent;
    if (hasObserved && observedOpponent) return observedOpponent;
    if (opponentObservedPickIds.length === 0) return null;
    return championRolePools(opponentObservedPickIds);
  }, [demoRolePools, hasObserved, observedOpponent, opponentObservedPickIds]);
  const [reserveFuturePicks, setReserveFuturePicks] = useState(reserveFutureByDefault);

  const candidateIds = useMemo(() => {
    const ids = new Set<string>([
      ...active.plannedPicks,
      ...COMPETITIVE_ROLES.flatMap((role) => c9RolePools[role]),
      ...(focusChampionId ? [focusChampionId] : []),
    ]);
    return Array.from(ids)
      .filter((id) => {
        const availability = championAvailability(state, id);
        return availability.availableNow || active.plannedPicks.includes(id);
      })
      .sort((a, b) => championName(a).localeCompare(championName(b)));
  }, [active.plannedPicks, c9RolePools, focusChampionId, state]);

  const [chosen, setChosen] = useState(focusChampionId ?? demoChampionId ?? "");
  useEffect(() => {
    if (focusChampionId) setChosen(focusChampionId);
  }, [focusChampionId]);
  const [replaceC9, setReplaceC9] = useState(demoReplacementId ?? "");
  const [replaceOpponent, setReplaceOpponent] = useState("");
  const [replaceBan, setReplaceBan] = useState("");
  const [fill, setFill] = useState("");
  const [alternateId, setAlternateId] = useState(demoAlternateId ?? "");
  useEffect(() => {
    if (replaceC9 && !active.plannedPicks.includes(replaceC9)) {
      const fallback = active.plannedPicks.find((id) => id === demoAlternateId || id === demoChampionId) ?? "";
      setReplaceC9(fallback);
    }
  }, [active.plannedPicks, replaceC9, demoAlternateId, demoChampionId]);
  const championId = candidateIds.includes(chosen) ? chosen : active.plannedPicks.find((id) => candidateIds.includes(id)) ?? candidateIds[0] ?? "";
  const roleHints = CHAMPIONS.find((champion) => champion.id === championId)?.roles ?? [];
  const replacements = useMemo(() => ({
    c9: replaceC9 || undefined,
    opponent: replaceOpponent || undefined,
    ban: replaceBan || undefined,
    fill: fill || undefined,
  }), [replaceC9, replaceOpponent, replaceBan, fill]);

  const results = useMemo(
    () =>
      ACTIONS.map((action) => ({
        ...action,
        result: simulateChampionScenario({
          state,
          action: action.id,
          championId,
          c9RolePools,
          opponentRolePools,
          poolSource,
          replacements,
          reserveFuturePicks,
        }),
      })),
    [state, championId, c9RolePools, opponentRolePools, poolSource, replacements, reserveFuturePicks],
  );
  const alternate = useMemo(
    () => simulateChampionScenario({
      state,
      action: "use-now",
      championId: alternateId || championId,
      c9RolePools,
      opponentRolePools,
      poolSource,
      replacements,
      reserveFuturePicks,
    }),
    [state, alternateId, championId, c9RolePools, opponentRolePools, poolSource, replacements, reserveFuturePicks],
  );
  const preserve = results.find((entry) => entry.id === "preserve")!.result;
  // Notes shared by every branch are listed once; branch-specific notes keep their label.
  const bottleneckLines = useMemo(() => {
    const notesFor = (result: ScenarioResult) => [
      ...COMPETITIVE_ROLES.flatMap((role) => {
        const coverage = result.c9Feasibility.perRole[role];
        return coverage.shortage > 0
          ? [`${ROLE_LABEL[role]} short by ${coverage.shortage}: ${coverage.covered}/${coverage.required} later-game slots coverable with ${coverage.liveOptions.length} live option${coverage.liveOptions.length === 1 ? "" : "s"}.`]
          : [];
      }),
      ...result.futurePlanConflicts.flatMap((change) => change.added.map((issue) => `Game ${change.gameIndex}: ${issue.message}`)),
    ];
    const perBranch = results.map(({ short, result }) => ({ short, notes: notesFor(result) }));
    const shared = perBranch[0]?.notes.filter((note) => perBranch.every((branch) => branch.notes.includes(note))) ?? [];
    return [
      ...shared.map((note) => `All scenarios — ${note}`),
      ...perBranch.flatMap(({ short, notes }) => notes.filter((note) => !shared.includes(note)).map((note) => `${short} — ${note}`)),
    ];
  }, [results]);

  function apply(action: ScenarioAction, label: string) {
    const outcome = applyChampionScenario({ state, action, championId, c9RolePools, opponentRolePools, poolSource, replacements, reserveFuturePicks });
    if (!outcome.applied) {
      setStorageNote(outcome.reason);
      return;
    }
    if (!window.confirm(`Apply "${label}" for ${championName(championId)} to Game ${active.gameIndex}? This edits the real plan.`)) return;
    onApply(outcome.state);
    setStorageNote(`Applied: ${label} (${championName(championId)}, Game ${active.gameIndex}).`);
  }

  const [editorText, setEditorText] = useState<Record<CompetitiveRole, string> | null>(null);
  const editorValues = editorText ?? formatCoachPoolText(coachPools ?? illustrativeC9RolePools());
  const parsedEditor = parseCoachPoolText(editorValues);

  return (
    <section aria-labelledby="scenario-heading" className="space-y-3">
      <header className="border-b border-line pb-2">
        <p className="eyebrow">What does this decision cost later? · Game {active.gameIndex} of {state.format}</p>
        <h2 id="scenario-heading" className="mt-1 text-lg font-semibold text-ink">Series scenario simulator</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Each column starts from the same current plan and treats Game {active.gameIndex} as finished. Picks by either team are spent for later games; bans are not. Nothing changes the real plan until you apply and confirm.
          {demoRolePools ? ` ${demoRolePools.label}` : ""}
        </p>
      </header>

      {preserve.futureGames > 0 ? (
        <TradeoffBrief
          keep={results.find((entry) => entry.id === "use-now")!.result}
          alternative={alternate}
          keepLabel={`Keep ${championName(championId)}`}
          alternativeLabel={`Use ${championName(alternateId || championId)} instead`}
          reserveFuturePicks={reserveFuturePicks}
          canUndo={canUndo}
          onUndo={onUndo}
          onApplyAlternative={() => {
            const outcome = applyChampionScenario({
              state,
              action: "use-now",
              championId: alternateId || championId,
              c9RolePools,
              opponentRolePools,
              poolSource,
              replacements,
              reserveFuturePicks,
            });
            if (!outcome.applied) {
              setStorageNote(outcome.reason);
              return;
            }
            onApply(outcome.state);
            setStorageNote(`Applied alternative: ${championName(alternateId || championId)}.`);
          }}
        />
      ) : null}
      <details className="border border-line bg-surface-raised px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Replacement rules for a full draft</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            If C9 is full, replace
            <select aria-label="C9 replacement" className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink" value={replaceC9} onChange={(event) => setReplaceC9(event.target.value)}>
              <option value="">Choose a C9 pick</option>
              {active.plannedPicks.map((id) => (
                <option key={id} value={id}>
                  {championName(id)}{roleHints.some((role) => CHAMPIONS.find((champion) => champion.id === id)?.roles.includes(role)) ? " · role overlap" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            If they are full, replace
            <select aria-label="Opponent replacement" className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink" value={replaceOpponent} onChange={(event) => setReplaceOpponent(event.target.value)}>
              <option value="">Choose an opponent pick</option>
              {active.opponentPicks.map((id) => <option key={id} value={id}>{championName(id)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            If bans are full, drop
            <select aria-label="Ban replacement" className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink" value={replaceBan} onChange={(event) => setReplaceBan(event.target.value)}>
              <option value="">Choose a ban</option>
              {active.priorityBans.map((id) => <option key={id} value={id}>{championName(id)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
            Fill a freed pick with
            <select aria-label="Freed slot fill" className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink" value={fill} onChange={(event) => setFill(event.target.value)}>
              <option value="">No fill yet</option>
              {candidateIds.filter((id) => id !== championId).map((id) => <option key={id} value={id}>{championName(id)}</option>)}
            </select>
          </label>
        </div>
      </details>
      {results.some(({ id, result }) => result.missingPrerequisite && (id === "use-now" || !demoChampionId)) ? (
        <ul className="space-y-1 text-xs text-warn" role="status">
          {results.filter(({ id, result }) => result.missingPrerequisite && (id === "use-now" || !demoChampionId)).map(({ short, result }) => (
            <li key={short}>{short}: {result.missingPrerequisite}</li>
          ))}
        </ul>
      ) : null}
      <label className="flex items-center gap-2 text-xs text-muted">
        <input type="checkbox" checked={reserveFuturePicks} onChange={(event) => setReserveFuturePicks(event.target.checked)} />
        Reserve later planned picks for this comparison
      </label>
      {preserve.futureGames > 0 ? (
        <div className="rounded-md border border-line bg-surface-raised px-3 py-2 text-xs text-muted">
          <p className="font-semibold text-ink">Joint future coverage</p>
          <p>
            Original plan: {preserve.baselineJoint.status === "opponent-unknown" ? "opponent unknown" : `${preserve.baselineJoint.maxCoveredSlots}/${preserve.baselineJoint.totalSlots}`}.
            {" "}Preserve: {preserve.joint.status === "opponent-unknown" ? "opponent unknown" : `${preserve.joint.maxCoveredSlots}/${preserve.joint.totalSlots}`}.
            {" "}{preserve.joint.explanations[0]}
          </p>
          <p>{preserve.joint.objective}</p>
          {preserve.joint.witnesses[0] ? (
            <p>
              Inspect: {preserve.joint.witnesses[0].slots.length} constrained slots, {preserve.joint.witnesses[0].championIds.map(championName).join(", ") || "no remaining champions"}.
            </p>
          ) : null}
        </div>
      ) : null}
      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
        Alternative champion
        <select aria-label="Alternative champion" className="rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink" value={alternateId || championId} onChange={(event) => setAlternateId(event.target.value)}>
          {candidateIds.map((id) => <option key={id} value={id}>{championName(id)}</option>)}
        </select>
      </label>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted" htmlFor="scenario-champion">
          Champion
          <select
            id="scenario-champion"
            className="touch-target rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm font-medium text-ink"
            value={championId}
            onChange={(event) => setChosen(event.target.value)}
          >
            {candidateIds.map((id) => (
              <option key={id} value={id}>
                {championName(id)}{active.plannedPicks.includes(id) ? " · planned C9 pick" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted" htmlFor="scenario-pool-source">
          C9 pool source
          <select
            id="scenario-pool-source"
            className="touch-target rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm font-medium text-ink"
            value={poolSource}
            onChange={(event) => setPreferredSource(event.target.value as ScenarioPoolSource)}
          >
            {availableSources.map((source) => (
              <option key={source} value={source}>{SOURCE_LABEL[source]}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted" htmlFor="scenario-depth">
          Pool depth
          <select
            id="scenario-depth"
            disabled={poolSource !== "grid-player-observed"}
            className="touch-target rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm font-medium text-ink disabled:opacity-50"
            value={minimumGames}
            onChange={(event) => setMinimumGames(Number(event.target.value))}
          >
            <option value={1}>Any game</option>
            <option value={2}>2+ games in role</option>
            <option value={3}>3+ games in role</option>
          </select>
        </label>
      </div>

      {preserve.futureGames === 0 ? (
        <p className="rounded-sm border border-line bg-surface-raised px-3 py-2 text-sm text-muted">
          Game {active.gameIndex} is the last game of this {state.format}; no later games are affected.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-line bg-surface-raised">
          <table className="w-full min-w-[34rem] border-collapse text-xs">
            <caption className="sr-only">
              Future impact of {championName(championId)} decisions for {preserve.futureGames === 1 ? `Game ${active.gameIndex + 1}` : `Games ${active.gameIndex + 1}–${active.gameIndex + preserve.futureGames}`}
            </caption>
            <thead className="border-b border-line bg-surface-sunken">
              <tr>
                <th scope="col" className="px-2 py-2 text-left font-semibold text-faint">
                  {championName(championId)} · {preserve.futureGames} later game{preserve.futureGames === 1 ? "" : "s"}
                </th>
                {results.map((entry) => (
                  <ScenarioColumnHeader key={entry.id} result={entry.result} label={entry.short} />
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr className="border-b border-line">
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">
                  C9 role slots coverable
                  <span className="block text-[0.65rem] font-normal text-faint">per role: covered/needed · live options</span>
                </th>
                {results.map(({ id, result }) => (
                  <td key={id} className="px-2 py-2">
                    <span className={result.c9Feasibility.feasible ? "text-ok" : "font-semibold text-warn"}>
                      {result.c9Feasibility.maxCoveredSlots}/{result.c9Feasibility.totalSlots}
                    </span>{" "}
                    {id !== "preserve" ? delta(result.c9Feasibility.maxCoveredSlots, preserve.c9Feasibility.maxCoveredSlots) : null}
                  </td>
                ))}
              </tr>
              {COMPETITIVE_ROLES.map((role) => (
                <tr key={role} className="border-b border-line">
                  <th scope="row" className="px-2 py-1.5 pl-4 text-left font-normal text-muted">
                    {ROLE_LABEL[role]}
                  </th>
                  {results.map(({ id, result }) => {
                    const coverage = result.c9Feasibility.perRole[role];
                    return (
                      <td key={id} className={`px-2 py-1.5 ${coverage.shortage > 0 ? "font-semibold text-danger" : "text-ink"}`}>
                        {coverage.covered}/{coverage.required} · {coverage.liveOptions.length}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="border-b border-line">
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">Naive count (double-counts flex)</th>
                {results.map(({ id, result }) => (
                  <td key={id} className="px-2 py-2 text-muted">{naiveRoleOptionCount(result.c9Feasibility)}/{result.c9Feasibility.totalSlots}</td>
                ))}
              </tr>
              <tr className="border-b border-line">
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">New future-plan conflicts</th>
                {results.map(({ id, result }) => {
                  const added = result.futurePlanConflicts.reduce((total, change) => total + change.added.length, 0);
                  return <td key={id} className={`px-2 py-2 ${added > 0 ? "font-semibold text-danger" : "text-ink"}`}>{added}</td>;
                })}
              </tr>
              <tr className="border-b border-line">
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">Backup branches invalidated</th>
                {results.map(({ id, result }) => (
                  <td key={id} className={`px-2 py-2 ${result.invalidatedBackupBranches.length > 0 ? "font-semibold text-danger" : "text-ink"}`}>
                    {result.invalidatedBackupBranches.length}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-line">
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">{opponentName} observed role slots coverable</th>
                {results.map(({ id, result }) => (
                  <td key={id} className="px-2 py-2">
                    {opponentRolePools === null ? "Unknown" : `${result.opponentFeasibility.maxCoveredSlots}/${result.opponentFeasibility.totalSlots}`}{" "}
                    {id !== "preserve" && opponentRolePools ? delta(result.opponentFeasibility.maxCoveredSlots, preserve.opponentFeasibility.maxCoveredSlots) : null}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-line">
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">Joint future coverage</th>
                {results.map(({ id, result }) => (
                  <td key={id} className="px-2 py-2">
                    {result.projection !== "complete" && result.projection !== "partial"
                      ? result.missingPrerequisite ?? result.reason
                      : result.joint.status === "opponent-unknown"
                        ? "Opponent unknown"
                        : `${result.joint.maxCoveredSlots}/${result.joint.totalSlots}`}
                  </td>
                ))}
              </tr>
              <tr className="border-b border-line">
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">Contested champions</th>
                {results.map(({ id, result }) => (
                  <td key={id} className="px-2 py-2">{result.joint.contestedChampionIds.length}</td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="px-2 py-2 text-left font-medium text-ink">Released / consumed</th>
                {results.map(({ id, result }) => (
                  <td key={id} className="px-2 py-2">
                    {result.releasedChampionIds.map(championName).join(", ") || "—"} / {result.consumedChampionIds.map(championName).join(", ") || "—"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="space-y-2">
        <p className="eyebrow">Bottlenecks and plan impact</p>
        <ul className="space-y-1.5 text-xs leading-relaxed text-muted">
          {bottleneckLines.map((line) => (
            <li key={line} className="border-l-2 border-warn pl-2">{line}</li>
          ))}
          {preserve.c9Feasibility.criticalChampionIds.length > 0 && preserve.futureGames > 0 ? (
            <li className="border-l-2 border-cyan pl-2">
              Even if preserved, losing any of {preserve.c9Feasibility.criticalChampionIds.slice(0, 6).map(championName).join(", ")} lowers future C9 role coverage (single-use champions the matching depends on).
            </li>
          ) : null}
          {results.every(({ result }) => result.bottleneckNotes.length === 0 && result.futurePlanConflicts.every((change) => change.added.length === 0)) ? (
            <li className="text-faint">No role shortage or new plan conflict in any scenario with these pools.</li>
          ) : null}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2">
        {results.map(({ id, label, result }) => (
          <button
            key={id}
            type="button"
            disabled={locked || !result.applicable || !result.changedPlan}
            title={result.note ?? result.reason ?? undefined}
            onClick={() => apply(id, label)}
            className="touch-target rounded-sm border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-cyan hover:bg-cyan/10 active:bg-cyan/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Apply: {label}
          </button>
        ))}
      </div>
      {storageNote ? <p className="text-xs text-muted" role="status">{storageNote}</p> : null}

      <details className="rounded-md border border-line bg-surface-raised px-3 py-2 text-xs text-muted">
        <summary className="touch-target cursor-pointer font-semibold text-ink">Assumptions and method</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          {results.flatMap(({ id, result }) => result.assumptions.map((text) => <li key={`${id}-${text}`}>{text}</li>))}
          {results.flatMap(({ id, short, result }) => (result.note ? [<li key={`${id}-note`}>{short}: {result.note}</li>] : []))}
          <li>Pool depth counts how often a current-lineup player was observed on a champion in that role; it is a repetition threshold, not a skill or mastery rating.</li>
          <li>Pool source: {SOURCE_LABEL[poolSource]}. Opponent pools: {hasObserved ? "observed local GRID player rows" : "opponent picks in the scouting sample, placed by curated champion-role tags (inferred)"}.</li>
          <li>Coverage is a maximum bipartite matching of future role/game slots to unique champions; a flex champion fills at most one slot across the series. Feasibility means a legal assignment exists under these pools, not that it is a good draft.</li>
          <li>Later-game plans are checked as if Game {active.gameIndex} were locked with its current picks.</li>
        </ul>
      </details>

      <details className="rounded-md border border-line bg-surface-raised px-3 py-2 text-xs text-muted">
        <summary className="touch-target cursor-pointer font-semibold text-ink">Edit coach role pools</summary>
        <p className="mt-2">Comma-separated champions per role. Stored only in this browser; labelled as coach-entered assumptions.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {COMPETITIVE_ROLES.map((role) => (
            <label key={role} className="flex flex-col gap-1 font-semibold" htmlFor={`coach-pool-${role}`}>
              {ROLE_LABEL[role]}
              <textarea
                id={`coach-pool-${role}`}
                rows={2}
                className="rounded-sm border border-line-strong bg-surface px-2 py-1 text-xs font-normal text-ink"
                value={editorValues[role]}
                onChange={(event) => setEditorText({ ...editorValues, [role]: event.target.value })}
              />
            </label>
          ))}
        </div>
        {parsedEditor.unknownNames.length > 0 ? (
          <p className="mt-2 text-danger" role="alert">Unknown champions: {parsedEditor.unknownNames.join(", ")}</p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!parsedEditor.pools}
            className="touch-target rounded-sm bg-cyan px-3 py-1.5 font-semibold text-paper disabled:opacity-40"
            onClick={() => {
              if (!parsedEditor.pools) return;
              const saved = saveCoachRolePools(window.localStorage, parsedEditor.pools);
              setCoachPools(parsedEditor.pools);
              setPreferredSource("coach-entered");
              setStorageNote(saved ? "Coach pools saved in this browser." : "Coach pools applied for this session; browser storage is unavailable.");
            }}
          >
            Save coach pools
          </button>
          <button
            type="button"
            className="touch-target rounded-sm border border-line-strong px-3 py-1.5 font-semibold text-ink"
            onClick={() => {
              clearCoachRolePools(window.localStorage);
              setCoachPools(null);
              setEditorText(null);
              setPreferredSource(null);
              setStorageNote("Coach pools reset.");
            }}
          >
            Reset
          </button>
        </div>
      </details>
    </section>
  );
}
