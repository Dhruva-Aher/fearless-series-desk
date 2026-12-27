"use client";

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
  type ChampionListKey,
} from "@/lib/fearless/engine";
import {
  isGameLocked,
  lockEligibility,
  lockGame,
  spentForGame,
  validateGamePlan,
} from "@/lib/fearless/locks";
import type { SeriesState } from "@/lib/types";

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
}: {
  state: SeriesState;
  onChange: (next: SeriesState) => void;
}) {
  const active = state.games.find((g) => g.gameIndex === state.activeGameIndex)!;
  const locked = isGameLocked(state, active.gameIndex);
  const spentBefore = spentForGame(state, active.gameIndex);
  const issues = validateGamePlan(state, active.gameIndex);
  const conflicts = issues.filter((issue) => issue.kind !== "incomplete");
  const lockEligibilityResult = lockEligibility(state, active.gameIndex);
  const remaining = availableChampionIds(allChampionIds(), state.spentChampions);
  const [lockError, setLockError] = useState<{
    gameIndex: SeriesState["activeGameIndex"];
    sourceState: SeriesState;
    message: string;
  } | null>(null);

  function setActive(gameIndex: SeriesState["activeGameIndex"]) {
    setLockError(null);
    onChange({ ...state, activeGameIndex: gameIndex });
  }

  function toggleList(key: ChampionListKey, championId: string) {
    const next = toggleGameChampion(state, active.gameIndex, key, championId);
    if (next !== state) onChange(next);
  }

  function lockAndAdvance() {
    try {
      setLockError(null);
      onChange(lockGame(state, active.gameIndex));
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
      className="section-anchor rise-in space-y-4"
      aria-labelledby="series-tree-heading"
    >
      <header className="border-b border-[var(--line)] pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
          Step 2 · Series plan
        </p>
        <h2
          id="series-tree-heading"
          className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight"
        >
          Fearless G1–G{state.format === "Bo3" ? 3 : 5}
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
          Choose bans and picks for the active game. Locking a game spends{" "}
          <strong className="font-semibold text-ink">both sides&apos; picks</strong> for
          the rest of the series. Bans do not spend champions.{" "}
          {remaining.length} champions remain in the demo pool.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Series games">
        {state.games.map((g) => {
          const isActive = g.gameIndex === state.activeGameIndex;
          return (
            <button
              key={g.gameIndex}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="active-game-plan"
              id={`game-tab-${g.gameIndex}`}
              onClick={() => setActive(g.gameIndex)}
              className={`touch-target rounded-sm px-3 py-2 text-sm font-semibold transition-colors ${
                isActive
                  ? "bg-ink text-white"
                  : "bg-white/80 text-ink hover:bg-cyan/10 active:bg-cyan/20"
              }`}
            >
              Game {g.gameIndex}
              {isGameLocked(state, g.gameIndex) ? (
                <span className="ml-2 text-xs opacity-80">
                  <span className="sr-only">, </span>Locked
                </span>
              ) : g.plannedPicks.length > 0 ? (
                <span className="ml-2 text-xs opacity-80">
                  <span className="sr-only">, </span>
                  {g.plannedPicks.length} C9 picks
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {state.spentChampions.length > 0 ? (
        <div className="rounded-sm border border-[var(--line)] bg-ink/[0.03] px-3 py-2">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
            Spent pool ({state.spentChampions.length}) — unavailable for later games
          </p>
          <p className="text-sm leading-relaxed">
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
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        <ChampionPicker
          key={`${active.gameIndex}-priorityBans`}
          title={`Game ${active.gameIndex} priority bans`}
          meaning="Banned-but-unpicked champions stay available later. Spent champions cannot be banned. Max 5."
          listKey="priorityBans"
          max={MAX_PRIORITY_BANS}
          gameIndex={active.gameIndex}
          state={state}
          selected={active.priorityBans}
          spent={spentBefore}
          blockedBy={[...active.plannedPicks, ...active.opponentPicks]}
          readOnly={locked}
          onToggle={(id) => toggleList("priorityBans", id)}
        />
        <ChampionPicker
          key={`${active.gameIndex}-plannedPicks`}
          title={`Game ${active.gameIndex} C9 picks`}
          meaning="These picks spend for both teams after lock. Max 5."
          listKey="plannedPicks"
          max={PICKS_PER_TEAM}
          gameIndex={active.gameIndex}
          state={state}
          selected={active.plannedPicks}
          spent={spentBefore}
          blockedBy={[...active.opponentPicks, ...active.priorityBans]}
          readOnly={locked}
          onToggle={(id) => toggleList("plannedPicks", id)}
        />
        <ChampionPicker
          key={`${active.gameIndex}-opponentPicks`}
          title={`Game ${active.gameIndex} opponent picks`}
          meaning="Their expected picks. Also spent after lock. Max 5."
          listKey="opponentPicks"
          max={PICKS_PER_TEAM}
          gameIndex={active.gameIndex}
          state={state}
          selected={active.opponentPicks}
          spent={spentBefore}
          blockedBy={[...active.plannedPicks, ...active.priorityBans]}
          readOnly={locked}
          onToggle={(id) => toggleList("opponentPicks", id)}
        />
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
          className="min-h-24 w-full rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm"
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
          className="touch-target rounded-sm bg-cyan px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-cyan-deep hover:text-white active:bg-cyan-active active:text-white disabled:cursor-not-allowed disabled:opacity-40"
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
    ...plan.priorityBans,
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
            className="touch-target rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
            value={denied}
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
            className="touch-target rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-medium normal-case tracking-normal text-ink"
            value={replaceWith}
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
          disabled={readOnly || !denied || !replaceWith}
          className="touch-target self-end rounded-sm border border-ink px-3 py-2 text-sm font-semibold transition-colors hover:border-cyan-deep hover:bg-cyan/10 active:bg-cyan/20 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => {
            if (readOnly || !denied || !replaceWith) return;
            onAdd(denied, replaceWith);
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
  onToggle,
}: {
  search: string;
  state: SeriesState;
  gameIndex: SeriesState["activeGameIndex"];
  listKey: ChampionListKey;
  selected: string[];
  readOnly?: boolean;
  onToggle: (id: string) => void;
}) {
  const normalizedSearch = search.trim().toLowerCase();
  const curated = CHAMPIONS.filter(
    (champion) =>
      !normalizedSearch || champion.name.toLowerCase().includes(normalizedSearch),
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
        className={`touch-target rounded-sm px-3 py-2 text-sm font-medium transition-colors ${
          unavailable
            ? "cursor-not-allowed bg-ink/5 text-muted line-through opacity-60"
            : isOn
              ? "bg-ink text-white"
              : readOnly
                ? "cursor-not-allowed bg-paper text-muted opacity-60"
                : "bg-paper text-ink transition-colors hover:bg-cyan/10 active:bg-cyan/20"
        }`}
      >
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
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
              {ROLE_LABEL[role]}
            </legend>
            <div className="flex flex-wrap gap-2">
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
          <div className="flex flex-wrap gap-2">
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
  onRemove,
}: {
  title: string;
  max: number;
  selected: string[];
  spent: string[];
  blockedBy: string[];
  readOnly?: boolean;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="mb-2" aria-label={`${title} selected`} role="group">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">
        Selected {selected.length}/{max}
        {readOnly ? " · Locked" : ""}
      </p>
      {selected.length === 0 ? (
        <p className="text-sm text-muted">None yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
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
                className={`flex items-center gap-1 rounded-sm border-l-4 bg-ink/[0.04] py-1 pl-2 pr-1 text-sm ${
                  problem ? "border-danger" : "border-ink"
                }`}
              >
                <span className="font-medium text-ink">{name}</span>
                <span className={`text-xs ${problem ? "font-semibold text-danger" : "text-muted"}`}>
                  {status}
                </span>
                <button
                  type="button"
                  disabled={readOnly}
                  aria-label={`Remove ${name} from ${title}`}
                  onClick={() => onRemove(id)}
                  className="touch-target ml-1 rounded-sm px-2 text-base leading-none text-ink transition-colors hover:bg-cyan/10 active:bg-cyan/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ChampionPicker({
  title,
  meaning,
  listKey,
  max,
  gameIndex,
  state,
  selected,
  spent,
  blockedBy,
  readOnly = false,
  onToggle,
}: {
  title: string;
  meaning: string;
  listKey: ChampionListKey;
  max: number;
  gameIndex: SeriesState["activeGameIndex"];
  state: SeriesState;
  selected: string[];
  spent: string[];
  blockedBy: string[];
  readOnly?: boolean;
  onToggle: (id: string) => void;
}) {
  // Search is local UI state; the parent keys each picker by game so it resets
  // whenever the game (or series) changes, without touching selections.
  const [search, setSearch] = useState("");

  return (
    <div role="group" aria-label={title} className="min-w-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mb-2 text-sm text-muted">{meaning}</p>
      <SelectedChampions
        title={title}
        max={max}
        selected={selected}
        spent={spent}
        blockedBy={blockedBy}
        readOnly={readOnly}
        onRemove={onToggle}
      />
      {!readOnly && selected.length >= max ? (
        <p className="mb-2 text-sm text-muted" role="status" aria-live="polite">
          All {selected.length}/{max} {listKey === "priorityBans" ? "priority bans" : "picks"} are
          selected. Remove one to add another.
        </p>
      ) : null}
      <label className="mb-2 block space-y-1 text-xs font-semibold text-muted">
        <span>Search champions</span>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Type a champion name"
          className="w-full rounded-sm border border-[var(--line-strong)] bg-white px-3 py-2 text-sm font-normal text-ink"
          aria-label={`Search ${title}`}
        />
        <span className="block font-normal">
          Curated champions stay grouped by role; search also finds match-data champions.
        </span>
      </label>
      <div className="space-y-3 rounded-sm border border-[var(--line)] bg-white/70 p-3">
        <ChampionPickerOptions
          search={search}
          state={state}
          gameIndex={gameIndex}
          listKey={listKey}
          selected={selected}
          readOnly={readOnly}
          onToggle={onToggle}
        />
      </div>
    </div>
  );
}
