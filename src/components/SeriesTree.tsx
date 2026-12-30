"use client";

import { gameBans } from "@/lib/fearless/bans";
import { useState } from "react";
import {
  CHAMPIONS,
  allChampionIds,
  championName,
  registeredOnlyChampionIds,
} from "@/lib/data/champions";
import {
  MAX_PRIORITY_BANS,
  PICKS_PER_TEAM,
  addDenialBranch,
  availableChampionIds,
  championRestriction,
  isChampionAvailable,
  removeDenialBranch,
  toggleGameChampion,
  updateGamePlan,
  type BoardListKey,
} from "@/lib/fearless/engine";
import {
  isGameLocked,
  lockEligibility,
  lockGame,
  spentForGame,
  validateGamePlan,
} from "@/lib/fearless/locks";
import type { SeriesState } from "@/lib/types";
import { assessGameDraft, type DraftValidationContext } from "@/lib/draft/validate";
import { championName as roleChampionName } from "@/lib/data/champions";
import { ChampionMark } from "./ChampionMark";

const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"] as const;
const ROLE_LABEL: Record<(typeof ROLE_ORDER)[number], string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export function SeriesTree({
  state,
  onChange,
  onCompareDecision,
  lockContext,
}: {
  state: SeriesState;
  onChange: (next: SeriesState) => void;
  onCompareDecision?: () => void;
  lockContext?: DraftValidationContext;
}) {
  const active = state.games.find((g) => g.gameIndex === state.activeGameIndex)!;
  const locked = isGameLocked(state, active.gameIndex);
  const spentBefore = spentForGame(state, active.gameIndex);
  const issues = validateGamePlan(state, active.gameIndex);
  const conflicts = issues.filter((issue) => issue.kind !== "incomplete");
  const [allowOffMeta, setAllowOffMeta] = useState(false);
  const draftAssessment = assessGameDraft(state, active.gameIndex, { ...lockContext, allowOffMeta });
  const lockEligibilityResult = lockEligibility(state, active.gameIndex, { ...lockContext, allowOffMeta });
  const remaining = availableChampionIds(allChampionIds(), state.spentChampions);
  const [lockError, setLockError] = useState<{
    gameIndex: SeriesState["activeGameIndex"];
    sourceState: SeriesState;
    message: string;
  } | null>(null);
  const [activeList, setActiveList] = useState<BoardListKey>("plannedPicks");
  const [search, setSearch] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_ORDER)[number] | "all">("all");

  function setActive(gameIndex: SeriesState["activeGameIndex"]) {
    setLockError(null);
    setSearch("");
    onChange({ ...state, activeGameIndex: gameIndex });
  }

  function toggleList(key: BoardListKey, championId: string) {
    const next = toggleGameChampion(state, active.gameIndex, key, championId);
    if (next !== state) onChange(next);
  }

  function lockAndAdvance() {
    try {
      setLockError(null);
      setSearch("");
      onChange(lockGame(state, active.gameIndex, { ...lockContext, allowOffMeta }));
    } catch (err) {
      setLockError({
        gameIndex: active.gameIndex,
        sourceState: state,
        message: err instanceof Error ? err.message : "Fearless lock failed",
      });
    }
  }

  return (
    <section
      id="series-tree"
      className="section-anchor space-y-3"
      aria-labelledby="series-tree-heading"
    >
      <header className="flex flex-wrap items-end justify-between gap-2 border-b border-line pb-3">
        <div>
          <p className="eyebrow">Draft board</p>
          <h2
            id="series-tree-heading"
            className="mt-1 font-display text-xl font-bold tracking-tight text-ink"
          >
            Fearless G1–G{state.format === "Bo3" ? 3 : 5}
          </h2>
        </div>
        <div className="max-w-xl space-y-1">
          <p className="text-xs leading-relaxed text-muted">
            Locking spends{" "}
            <strong className="font-semibold text-ink">both sides&apos; picks</strong> for the rest
            of the series; bans spend nothing. {remaining.length} champions remain live.
          </p>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-[0.68rem] text-faint">
            <span className="text-team-c9">C9 selected</span>
            <span className="text-team-opponent">Opponent selected</span>
            <span>Banned this game</span>
            <span className="line-through">Spent earlier</span>
          </p>
        </div>
      </header>

      <div
        className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:[grid-template-columns:repeat(var(--series-games),minmax(0,1fr))]"
        style={{ ["--series-games" as string]: String(state.games.length) }}
        role="tablist"
        aria-label="Series games"
      >
        {state.games.map((g) => {
          const isActive = g.gameIndex === state.activeGameIndex;
          const gameLocked = isGameLocked(state, g.gameIndex);
          const gameConflicts = gameLocked
            ? 0
            : validateGamePlan(state, g.gameIndex).filter((issue) => issue.kind !== "incomplete").length;
          return (
            <button
              key={g.gameIndex}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="active-game-plan"
              id={`game-tab-${g.gameIndex}`}
              onClick={() => setActive(g.gameIndex)}
              className={`touch-target flex min-w-0 flex-col items-start rounded-sm border px-2.5 py-1.5 text-left transition-colors ${
                isActive
                  ? "border-cyan bg-cyan/15 text-ink"
                  : "border-line bg-surface-raised text-ink hover:border-cyan/50 hover:bg-cyan/10 active:bg-cyan/20"
              }`}
            >
              <span className="text-sm font-semibold">Game {g.gameIndex}<span className="sr-only">,</span></span>
              <span className={`max-w-full truncate text-[0.68rem] ${gameConflicts > 0 ? "font-semibold text-danger" : gameLocked ? "text-ok" : "text-faint"}`}>
                {gameLocked
                  ? "Locked"
                  : gameConflicts > 0
                    ? `${gameConflicts} conflict${gameConflicts === 1 ? "" : "s"}`
                    : `C9 ${g.plannedPicks.length}/${PICKS_PER_TEAM} · Opp ${g.opponentPicks.length}/${PICKS_PER_TEAM}`}
              </span>
            </button>
          );
        })}
      </div>

      {state.spentChampions.length > 0 ? (
        <div className="rounded-sm border border-line bg-surface-sunken px-3 py-2">
          <p className="eyebrow mb-1">
            Spent pool ({state.spentChampions.length}) — unavailable for later games
          </p>
          <p className="text-xs leading-relaxed text-muted">
            {state.spentChampions.map(championName).join(" · ")}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">No champions spent yet. The series opens on Game 1.</p>
      )}

      <div
        id="active-game-plan"
        role="tabpanel"
        aria-labelledby={`game-tab-${active.gameIndex}`}
        className="space-y-3"
      >
        <div className="grid gap-2 lg:grid-cols-2">
          <ChampionPicker
            title={`Game ${active.gameIndex} C9 picks`}
            meaning="Spent for both teams after lock."
            max={PICKS_PER_TEAM}
            selected={active.plannedPicks}
            spent={spentBefore}
            blockedBy={[...active.opponentPicks, ...gameBans(active)]}
            readOnly={locked}
            tone="c9"
            active={activeList === "plannedPicks"}
            search={search}
            onSearch={setSearch}
            onActivate={() => setActiveList("plannedPicks")}
            onToggle={(id) => toggleList("plannedPicks", id)}
          />
          <ChampionPicker
            title={`Game ${active.gameIndex} opponent picks`}
            meaning="Expected picks; also spent after lock."
            max={PICKS_PER_TEAM}
            selected={active.opponentPicks}
            spent={spentBefore}
            blockedBy={[...active.plannedPicks, ...gameBans(active)]}
            readOnly={locked}
            tone="opponent"
            active={activeList === "opponentPicks"}
            search={search}
            onSearch={setSearch}
            onActivate={() => setActiveList("opponentPicks")}
            onToggle={(id) => toggleList("opponentPicks", id)}
          />
        </div>
        <ChampionPicker
          title={`Game ${active.gameIndex} priority bans`}
          meaning="Bans spend nothing."
          max={MAX_PRIORITY_BANS}
          selected={active.priorityBans}
          spent={spentBefore}
          blockedBy={[...active.plannedPicks, ...active.opponentPicks]}
          readOnly={locked}
          tone="neutral"
          active={activeList === "priorityBans"}
          search={search}
          onSearch={setSearch}
          onActivate={() => setActiveList("priorityBans")}
          onToggle={(id) => toggleList("priorityBans", id)}
        />
        <ChampionPicker
          title={`Game ${active.gameIndex} observed opponent bans`}
          meaning="Only bans they actually made. Removes the same champion from priority bans."
          max={MAX_PRIORITY_BANS}
          selected={active.opponentBans ?? []}
          spent={spentBefore}
          blockedBy={[...active.plannedPicks, ...active.opponentPicks]}
          tone="opponent"
          active={activeList === "opponentBans"}
          search={search}
          onSearch={setSearch}
          onActivate={() => setActiveList("opponentBans")}
          onToggle={(id) => toggleList("opponentBans", id)}
        />
        <div className="rounded-md border border-line bg-surface-raised p-3">
          <div className="mb-2 flex flex-wrap items-end gap-2">
            <p className="mr-auto text-sm font-semibold text-ink">
              Champion browser · {activeList === "plannedPicks" ? "C9 picks" : activeList === "opponentPicks" ? "opponent picks" : activeList === "priorityBans" ? "priority bans" : "observed opponent bans"}
            </p>
            {onCompareDecision ? (
              <button
                type="button"
                onClick={onCompareDecision}
                className="touch-target rounded-sm border border-cyan/60 px-2 py-1 text-xs font-semibold text-ink"
              >
                Compare decision
              </button>
            ) : null}
            <label className="flex items-center gap-1 text-xs text-muted">
              <input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} />
              Available only
            </label>
            <label className="text-xs text-muted">
              Role
              <select
                className="ml-1 rounded-sm border border-line-strong bg-surface px-2 py-1 text-sm text-ink"
                value={roleFilter}
                onChange={(event) => setRoleFilter(event.target.value as typeof roleFilter)}
                aria-label="Filter champions by role"
              >
                <option value="all">All roles</option>
                {ROLE_ORDER.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
              </select>
            </label>
          </div>
          <div
            className="max-h-72 space-y-3 overflow-y-auto rounded-sm border border-line bg-surface-sunken p-2.5 [scrollbar-width:thin]"
            onKeyDown={(event) => {
              if (event.key !== "Enter" || (locked && activeList !== "opponentBans")) return;
              const first = event.currentTarget.querySelector<HTMLButtonElement>("button:not(:disabled)");
              if (!first) return;
              event.preventDefault();
              first.click();
            }}
          >
            <ChampionPickerOptions
              search={search}
              state={state}
              gameIndex={active.gameIndex}
              listKey={activeList}
              selected={active[activeList] ?? []}
              readOnly={locked && activeList !== "opponentBans"}
              availableOnly={availableOnly}
              roleFilter={roleFilter}
              onToggle={(id) => toggleList(activeList, id)}
            />
          </div>
        </div>
      </div>

      <label className="block space-y-1" htmlFor="win-condition">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          Win condition
        </span>
        <span className="block text-sm text-muted">
          How this game is supposed to play out if the draft holds.
        </span>
        <textarea
          id="win-condition"
          name="win-condition"
          className="min-h-24 w-full rounded-sm border border-line-strong bg-surface-raised px-3 py-2 text-sm"
          value={active.winCondition}
          readOnly={locked}
          aria-readonly={locked}
          onChange={(e) =>
            onChange(
              updateGamePlan(state, active.gameIndex, {
                winCondition: e.target.value,
              }),
            )
          }
          placeholder="Deny their Xin blind, force weakside top, stack Herald fights…"
        />
      </label>

      <BranchEditor
        key={active.gameIndex}
        plan={active}
        spent={spentBefore}
        readOnly={locked}
        onAdd={(denied, replaceWith) => {
          const next = addDenialBranch(state, active.gameIndex, denied, replaceWith);
          if (next !== state) onChange(next);
        }}
        onRemove={(denied, replaceWith) => {
          const next = removeDenialBranch(state, active.gameIndex, denied, replaceWith);
          if (next !== state) onChange(next);
        }}
      />

      {conflicts.length > 0 ? (
        <div className="rounded-sm border-l-4 border-danger bg-danger/5 px-3 py-2" role="alert">
          <p className="text-sm font-semibold text-danger">
            Game {active.gameIndex} has {conflicts.length} Fearless conflict
            {conflicts.length === 1 ? "" : "s"}; resolve before locking.
          </p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink">
            {conflicts.map((issue) => (
              <li key={`${issue.kind}-${issue.message}`}>{issue.message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {draftAssessment.c9 && active.plannedPicks.length === 5 ? (
        <div className={`border px-3 py-2 text-sm ${draftAssessment.c9.status === "feasible" ? "border-line text-muted" : "border-warn/50 text-ink"}`} role="status">
          <p className="font-semibold">
            C9 roles: {draftAssessment.c9.status === "feasible" ? "five roles covered" : draftAssessment.c9.status.replace("-", " ")}
          </p>
          {draftAssessment.c9.assignments.length > 0 ? (
            <p className="mt-1 text-xs text-muted">
              {draftAssessment.c9.assignments.map((row) => `${row.role} ${roleChampionName(row.championId)}`).join(" · ")}
            </p>
          ) : null}
          {draftAssessment.c9.status !== "feasible" ? (
            <p className="mt-1 text-xs">{draftAssessment.c9.explanations[0]}</p>
          ) : null}
          {draftAssessment.c9.replacements.length > 0 ? (
            <p className="mt-1 text-xs text-muted">
              Replacements that restore a role: {draftAssessment.c9.replacements.map((row) => roleChampionName(row.championId)).join(", ")}.
            </p>
          ) : null}
          {draftAssessment.opponent && draftAssessment.opponent.status !== "feasible" ? (
            <p className="mt-1 text-xs">{draftAssessment.opponent.explanations[0]}</p>
          ) : null}
          {draftAssessment.c9.status !== "feasible" || draftAssessment.opponent?.status === "role-infeasible" || draftAssessment.opponent?.status === "role-uncertain" ? (
            <label className="mt-2 flex items-center gap-2 text-xs">
              <input type="checkbox" checked={allowOffMeta} onChange={(event) => setAllowOffMeta(event.target.checked)} />
              Allow an explicit off-meta lock. This does not make the composition role-feasible.
            </label>
          ) : null}
        </div>
      ) : null}

      {lockError && lockError.gameIndex === active.gameIndex && lockError.sourceState === state ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {lockError.message}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={lockAndAdvance}
          disabled={!lockEligibilityResult.ok}
          className="touch-target rounded-sm bg-cyan px-4 py-2 text-sm font-semibold text-paper transition-colors hover:bg-cyan-deep active:bg-cyan-active disabled:cursor-not-allowed disabled:opacity-40"
        >
          {locked
            ? `Game ${active.gameIndex} is locked`
            : `Lock Game ${active.gameIndex} picks and advance`}
        </button>
        <p className="text-sm text-muted">
          {locked
            ? "Read-only: these picks are spent for the rest of the series."
            : !lockEligibilityResult.ok && lockEligibilityResult.reason === "order"
              ? lockEligibilityResult.message
              : conflicts.length > 0
              ? "Resolve the conflicts above to lock."
              : !lockEligibilityResult.ok
                ? lockEligibilityResult.message
                : "Spends C9 picks and their picks for the rest of the series."}
        </p>
      </div>
    </section>
  );
}

function BranchEditor({
  plan,
  spent,
  readOnly,
  onAdd,
  onRemove,
}: {
  plan: SeriesState["games"][number];
  spent: string[];
  readOnly: boolean;
  onAdd: (denied: string, replaceWith: string) => void;
  onRemove: (denied: string, replaceWith: string) => void;
}) {
  const [denied, setDenied] = useState("");
  const [replaceWith, setReplaceWith] = useState("");
  const deniedOptions = plan.plannedPicks.filter(
    (id) => !plan.branchIfDenied.some((b) => b.denied === id),
  );
  const usedInGame = new Set([
    ...plan.plannedPicks,
    ...plan.opponentPicks,
    ...gameBans(plan),
  ]);
  const usedBackups = new Set(plan.branchIfDenied.map((branch) => branch.replaceWith));
  // Backups must be live: not spent earlier in the series and not already
  // banned or picked by either side in this game, or assigned to another branch.
  const backupChampionIds = allChampionIds()
    .filter(
      (id) =>
        isChampionAvailable(id, spent) && !usedInGame.has(id) && !usedBackups.has(id),
    )
    .sort((a, b) => championName(a).localeCompare(championName(b)));
  // Derive the effective choices from the current legal options so a stale
  // selection (e.g. the denied pick was removed) can never be submitted.
  const effectiveDenied = deniedOptions.includes(denied) ? denied : "";
  const effectiveReplaceWith =
    backupChampionIds.includes(replaceWith) && replaceWith !== effectiveDenied ? replaceWith : "";
  const canAdd = !readOnly && effectiveDenied !== "" && effectiveReplaceWith !== "";

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-ink">Branch if denied</h3>
      <p className="text-sm text-muted">
        Backup plan if a key C9 pick is banned or already spent.
      </p>
      {plan.branchIfDenied.length === 0 ? (
        <p className="text-sm text-muted">No branches yet.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {plan.branchIfDenied.map((b) => (
            <li
              key={`${b.denied}-${b.replaceWith}`}
              className="flex flex-wrap items-center gap-2"
            >
              <span>
                If {championName(b.denied)} is gone, play {championName(b.replaceWith)}
              </span>
              <button
                type="button"
                disabled={readOnly}
                className="touch-target text-sm text-ink underline disabled:cursor-not-allowed disabled:opacity-40"
                onClick={() => onRemove(b.denied, b.replaceWith)}
              >
                Remove branch
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <label className="flex min-w-44 flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-muted">
          Denied pick
          <select
            className="touch-target rounded-sm border border-line-strong bg-surface-raised px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
            value={effectiveDenied}
            disabled={readOnly}
            onChange={(e) => setDenied(e.target.value)}
          >
            <option value="">Choose a planned C9 pick</option>
            {deniedOptions.map((id) => (
              <option key={id} value={id}>
                {championName(id)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-44 flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wider text-muted">
          Replace with
          <select
            className="touch-target rounded-sm border border-line-strong bg-surface-raised px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
            value={effectiveReplaceWith}
            disabled={readOnly}
            onChange={(e) => setReplaceWith(e.target.value)}
          >
            <option value="">Choose a backup champion</option>
            {backupChampionIds.map((id) => (
              <option key={id} value={id}>
                {championName(id)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!canAdd}
          className="touch-target self-end rounded-sm border border-ink px-3 py-2 text-sm font-semibold transition-colors hover:border-cyan-deep hover:bg-cyan/10 active:bg-cyan/20 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => {
            if (!canAdd) return;
            onAdd(effectiveDenied, effectiveReplaceWith);
            setDenied("");
            setReplaceWith("");
          }}
        >
          Add branch
        </button>
      </div>
    </div>
  );
}

export function ChampionPickerOptions({
  search,
  state,
  gameIndex,
  listKey,
  selected,
  readOnly = false,
  availableOnly = false,
  roleFilter = "all",
  onToggle,
}: {
  search: string;
  state: SeriesState;
  gameIndex: SeriesState["activeGameIndex"];
  listKey: BoardListKey;
  selected: string[];
  readOnly?: boolean;
  availableOnly?: boolean;
  roleFilter?: (typeof ROLE_ORDER)[number] | "all";
  onToggle: (id: string) => void;
}) {
  const normalizedSearch = search.trim().toLowerCase();
  const curated = CHAMPIONS.filter(
    (champion) =>
      (!normalizedSearch || champion.name.toLowerCase().includes(normalizedSearch)) &&
      (roleFilter === "all" || champion.roles.includes(roleFilter)),
  );
  const extra = normalizedSearch
    ? registeredOnlyChampionIds()
        .map((id) => ({ id, name: championName(id) }))
        .filter((champion) => champion.name.toLowerCase().includes(normalizedSearch))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  function renderChampion(id: string, name: string) {
    const restriction = championRestriction(state, gameIndex, listKey, id);
    const isOn = selected.includes(id);
    const unavailable =
      restriction.kind !== "available" && restriction.kind !== "selected";
    const disabled = readOnly || unavailable;
    if (availableOnly && unavailable && !isOn) return null;
    const reason = readOnly
      ? "game locked"
      : restriction.kind === "spent"
        ? "spent"
        : restriction.kind === "banned"
          ? "banned this game"
          : restriction.kind === "picked-by-c9"
            ? "picked by C9 this game"
            : restriction.kind === "picked-by-opponent"
              ? "picked by opponent this game"
              : restriction.kind === "list-full"
                ? `list full (${restriction.current}/${restriction.max})`
                : restriction.kind === "selected"
                  ? "selected"
                  : restriction.kind === "locked"
                    ? "game locked"
                    : restriction.kind === "not-in-series"
                      ? "not in this series"
                      : "available";

    return (
      <button
        key={id}
        type="button"
        disabled={disabled}
        aria-pressed={isOn}
        aria-label={`${name}, ${reason}`}
        onClick={() => onToggle(id)}
        className={`champ-chip inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs font-medium transition-colors ${
          unavailable
            ? "cursor-not-allowed border-transparent bg-surface-sunken text-faint line-through"
            : isOn
              ? "border-cyan bg-cyan/20 text-ink"
              : readOnly
                ? "cursor-not-allowed border-line bg-surface text-faint"
                : "border-line bg-surface text-ink hover:border-cyan/60 hover:bg-cyan/10 active:bg-cyan/20"
        }`}
      >
        <ChampionMark championId={id} role={CHAMPIONS.find((champion) => champion.id === id)?.roles[0]} size="sm" />
        {name}
      </button>
    );
  }

  const hasCurated = curated.length > 0;
  if (!hasCurated && extra.length === 0) {
    return <p className="text-sm text-muted">No champions match this search.</p>;
  }

  return (
    <>
      {ROLE_ORDER.map((role) => {
        const champs = curated.filter((champion) => champion.roles[0] === role);
        if (champs.length === 0) return null;
        return (
          <fieldset key={role} className="min-w-0">
            <legend className="eyebrow mb-1">
              {ROLE_LABEL[role]}
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {champs.map((champion) => renderChampion(champion.id, champion.name))}
            </div>
          </fieldset>
        );
      })}
      {extra.length > 0 ? (
        <fieldset className="min-w-0">
          <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
            Other (seen in match data)
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {extra.map((champion) => renderChampion(champion.id, champion.name))}
          </div>
        </fieldset>
      ) : null}
    </>
  );
}

/**
 * Always-visible list of the game plan's selections for one picker, so a
 * choice never disappears behind the search filter. Reads straight from the
 * game plan (no duplicate state).
 */
export function SelectedChampions({
  title,
  max,
  selected,
  spent,
  blockedBy,
  readOnly = false,
  tone = "neutral",
  onRemove,
}: {
  title: string;
  max: number;
  selected: string[];
  spent: string[];
  blockedBy: string[];
  readOnly?: boolean;
  tone?: PickerTone;
  onRemove: (id: string) => void;
}) {
  const emptySlots = Math.max(0, max - selected.length);
  return (
    <div className="mb-2" aria-label={`${title} selected`} role="group">
      <p className="eyebrow mb-1">
        Selected {selected.length}/{max}
        {readOnly ? " · Locked" : ""}
      </p>
      {selected.length === 0 ? <p className="sr-only">None yet.</p> : null}
      <div className="flex flex-wrap gap-1.5">
        <ul className="contents">
          {selected.map((id) => {
            const name = championName(id);
            const status = !isChampionAvailable(id, spent)
              ? "Previously spent"
              : blockedBy.includes(id)
                ? "Conflict"
                : readOnly
                  ? "Locked"
                  : "Selected";
            const problem = status === "Previously spent" || status === "Conflict";
            return (
              <li
                key={id}
                className={`flex min-h-9 items-center gap-1 rounded-sm border-l-4 bg-surface-sunken py-0.5 pl-2 pr-0.5 text-sm ${
                  problem ? "border-danger" : TONE_BORDER[tone]
                }`}
              >
                <span className="font-medium text-ink">{name}</span>
                <ChampionMark championId={id} size="sm" />
                <span className={problem ? "text-xs font-semibold text-danger" : "sr-only"}>
                  {status}
                </span>
                <button
                  type="button"
                  disabled={readOnly}
                  aria-label={`Remove ${name} from ${title}`}
                  onClick={() => onRemove(id)}
                  className="champ-chip ml-0.5 rounded-sm px-2 text-base leading-none text-ink transition-colors hover:bg-cyan/10 active:bg-cyan/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
        {Array.from({ length: emptySlots }, (_, index) => (
          <button
            key={`empty-${index}`}
            type="button"
            disabled={readOnly}
            aria-label={`Empty slot ${selected.length + index + 1} in ${title}`}
            onClick={() => onRemove("")}
            className="flex h-8 w-9 items-center justify-center rounded-sm border border-dashed border-line text-[0.68rem] text-faint disabled:opacity-40"
          >
            {selected.length + index + 1}
          </button>
        ))}
      </div>
    </div>
  );
}

type PickerTone = "c9" | "opponent" | "neutral";

const TONE_BORDER: Record<PickerTone, string> = {
  c9: "border-team-c9",
  opponent: "border-team-opponent",
  neutral: "border-line-strong",
};

const TONE_TEXT: Record<PickerTone, string> = {
  c9: "text-team-c9",
  opponent: "text-team-opponent",
  neutral: "text-ink",
};

function ChampionPicker({
  title,
  meaning,
  max,
  selected,
  spent,
  blockedBy,
  readOnly = false,
  tone = "neutral",
  active = false,
  search,
  onSearch,
  onActivate,
  onToggle,
}: {
  title: string;
  meaning: string;
  tone?: PickerTone;
  max: number;
  selected: string[];
  spent: string[];
  blockedBy: string[];
  readOnly?: boolean;
  active?: boolean;
  search: string;
  onSearch: (value: string) => void;
  onActivate: () => void;
  onToggle: (id: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={title}
      className={`min-w-0 rounded-md border border-line border-t-2 bg-surface-raised p-2 ${TONE_BORDER[tone]} ${active ? "ring-1 ring-cyan" : ""}`}
    >
      <button type="button" className="mb-1 w-full text-left" onClick={onActivate} aria-pressed={active}>
        <h3 className={`text-sm font-semibold ${TONE_TEXT[tone]}`}>{title}</h3>
        <p className="text-xs text-faint">{meaning}</p>
      </button>
      <SelectedChampions
        title={title}
        max={max}
        selected={selected}
        spent={spent}
        blockedBy={blockedBy}
        readOnly={readOnly}
        tone={tone}
        onRemove={(id) => {
          onActivate();
          if (id) onToggle(id);
        }}
      />
      {!readOnly && selected.length >= max ? (
        <p className="text-xs text-muted" role="status">
          All {selected.length}/{max} selected. Remove one to add another.
        </p>
      ) : null}
      <label className="mt-1 block">
        <span className="sr-only">Search {title}</span>
        <input
          type="search"
          value={active ? search : ""}
          onFocus={onActivate}
          onChange={(event) => {
            onActivate();
            onSearch(event.target.value);
          }}
          placeholder="Search"
          className="w-full rounded-sm border border-line-strong bg-surface px-2 py-1.5 text-sm text-ink"
          aria-label={`Search ${title}`}
        />
      </label>
    </div>
  );
}
