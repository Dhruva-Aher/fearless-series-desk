import { gameBans } from "@/lib/fearless/bans";
import { championName } from "@/lib/data/champions";
import { assessGameDraft, type DraftValidationContext } from "@/lib/draft/validate";
import type { GamePlan, SeriesState } from "@/lib/types";
import { MAX_PRIORITY_BANS, PICKS_PER_TEAM, lockGamePicks } from "./engine";

type GameIndex = GamePlan["gameIndex"];

export type PlanIssueKind =
  | "spent-pick"
  | "spent-ban"
  | "both-sides"
  | "ban-and-pick"
  | "duplicate"
  | "over-limit"
  | "invalid-branch"
  | "incomplete";

export interface PlanIssue {
  kind: PlanIssueKind;
  championId?: string;
  message: string;
}

export type LockEligibility =
  | { ok: true; issues: [] }
  | {
      ok: false;
      reason: "missing" | "locked" | "order" | "issues";
      message: string;
      issues: PlanIssue[];
    };

export function isGameLocked(state: SeriesState, gameIndex: GameIndex): boolean {
  return state.lockedGames?.includes(gameIndex) ?? false;
}

/**
 * Re-derive the spent pool from the picks of every locked game. Use after any
 * transition that rewrites a locked game (for example a counterfactual repair),
 * so `spentChampions` never drifts from the draft it describes.
 */
export function withDerivedSpent(state: SeriesState): SeriesState {
  const spent = state.games
    .filter((g) => isGameLocked(state, g.gameIndex))
    .flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]);
  return { ...state, spentChampions: Array.from(new Set(spent)) };
}

/**
 * Champions unavailable from one game's point of view. A locked game must not
 * count its own picks (or later games') against itself.
 */
export function spentForGame(state: SeriesState, gameIndex: GameIndex): string[] {
  if (!isGameLocked(state, gameIndex)) return state.spentChampions;
  return state.games
    .filter((g) => g.gameIndex < gameIndex && isGameLocked(state, g.gameIndex))
    .flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]);
}

function duplicates(ids: string[]): string[] {
  return Array.from(new Set(ids.filter((id, i) => ids.indexOf(id) !== i)));
}

/**
 * Single source of truth for whether a game's plan obeys Fearless rules given
 * the series state. Planning may be incomplete; only "incomplete" issues are
 * expected while a future game is still being drafted. Any issue blocks lock.
 */
export function validateGamePlan(state: SeriesState, gameIndex: GameIndex): PlanIssue[] {
  const game = state.games.find((g) => g.gameIndex === gameIndex);
  if (!game) return [];
  const spent = new Set(spentForGame(state, gameIndex));
  const issues: PlanIssue[] = [];
  const name = championName;

  const lists = [
    { ids: game.plannedPicks, label: "C9 picks", max: PICKS_PER_TEAM },
    { ids: game.opponentPicks, label: "opponent picks", max: PICKS_PER_TEAM },
    { ids: game.priorityBans, label: "priority bans", max: MAX_PRIORITY_BANS },
    { ids: game.opponentBans ?? [], label: "observed opponent bans", max: MAX_PRIORITY_BANS },
  ];
  for (const { ids, label, max } of lists) {
    for (const id of duplicates(ids)) {
      issues.push({ kind: "duplicate", championId: id, message: `${name(id)} is listed twice in ${label}.` });
    }
    if (new Set(ids).size > max) {
      issues.push({ kind: "over-limit", message: `Game ${gameIndex} has more than ${max} ${label}.` });
    }
  }

  for (const id of new Set([...game.plannedPicks, ...game.opponentPicks])) {
    if (spent.has(id)) {
      issues.push({
        kind: "spent-pick",
        championId: id,
        message: `${name(id)} is already spent in an earlier game and cannot be picked in Game ${gameIndex}.`,
      });
    }
  }
  for (const id of gameBans(game)) {
    if (spent.has(id)) {
      issues.push({
        kind: "spent-ban",
        championId: id,
        message: `${name(id)} is already spent in an earlier game and cannot be banned in Game ${gameIndex}.`,
      });
    }
  }
  for (const id of new Set(game.plannedPicks)) {
    if (game.opponentPicks.includes(id)) {
      issues.push({ kind: "both-sides", championId: id, message: `${name(id)} cannot be picked by both teams.` });
    }
  }
  for (const id of new Set(game.priorityBans)) {
    if (game.opponentBans?.includes(id)) {
      issues.push({ kind: "duplicate", championId: id, message: `${name(id)} is listed as banned by both teams; a champion can only be banned once.` });
    }
  }
  for (const id of gameBans(game)) {
    if (game.plannedPicks.includes(id) || game.opponentPicks.includes(id)) {
      issues.push({ kind: "ban-and-pick", championId: id, message: `${name(id)} cannot be both banned and picked.` });
    }
  }

  const usedInGame = new Set([...game.plannedPicks, ...game.opponentPicks, ...gameBans(game)]);
  const branchDenied = new Set<string>();
  const branchReplacements = new Set<string>();
  for (const branch of game.branchIfDenied) {
    const label = `Backup ${name(branch.denied)} → ${name(branch.replaceWith)}`;
    if (!game.plannedPicks.includes(branch.denied)) {
      issues.push({ kind: "invalid-branch", championId: branch.denied, message: `${label}: ${name(branch.denied)} is no longer a planned C9 pick.` });
    } else if (branchDenied.has(branch.denied)) {
      issues.push({ kind: "invalid-branch", championId: branch.denied, message: `${label}: ${name(branch.denied)} already has a backup.` });
    }
    branchDenied.add(branch.denied);
    if (branchReplacements.has(branch.replaceWith)) {
      issues.push({
        kind: "invalid-branch",
        championId: branch.replaceWith,
        message: `Backup ${name(branch.replaceWith)} is already used by another denial branch; each branch needs a distinct replacement.`,
      });
    }
    branchReplacements.add(branch.replaceWith);
    if (spent.has(branch.replaceWith)) {
      issues.push({ kind: "invalid-branch", championId: branch.replaceWith, message: `${label}: ${name(branch.replaceWith)} is already spent.` });
    } else if (usedInGame.has(branch.replaceWith)) {
      issues.push({ kind: "invalid-branch", championId: branch.replaceWith, message: `${label}: ${name(branch.replaceWith)} is already banned or picked this game.` });
    }
  }

  const ours = new Set(game.plannedPicks).size;
  const theirs = new Set(game.opponentPicks).size;
  if (ours < PICKS_PER_TEAM || theirs < PICKS_PER_TEAM) {
    issues.push({
      kind: "incomplete",
      message: `Game ${gameIndex} needs ${PICKS_PER_TEAM} C9 and ${PICKS_PER_TEAM} opponent picks to lock (has ${ours} and ${theirs}).`,
    });
  }

  return issues;
}

/** Shared lock preflight for the planner UI and the state transition itself. */
export function lockEligibility(
  state: SeriesState,
  gameIndex: GameIndex,
  context: DraftValidationContext = {},
): LockEligibility {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game) {
    return {
      ok: false,
      reason: "missing",
      message: `Game ${gameIndex} is not part of this ${state.format} series.`,
      issues: [],
    };
  }
  if (isGameLocked(state, gameIndex)) {
    return {
      ok: false,
      reason: "locked",
      message: `Game ${gameIndex} is already locked.`,
      issues: [],
    };
  }

  const earlierUnlocked = state.games
    .filter((candidate) => candidate.gameIndex < gameIndex)
    .find((candidate) => !isGameLocked(state, candidate.gameIndex));
  if (earlierUnlocked) {
    return {
      ok: false,
      reason: "order",
      message: `Lock Game ${earlierUnlocked.gameIndex} before locking Game ${gameIndex}.`,
      issues: [],
    };
  }

  const issues = validateGamePlan(state, gameIndex);
  if (issues.length > 0) {
    return {
      ok: false,
      reason: "issues",
      message: issues[0].message,
      issues,
    };
  }
  const draft = assessGameDraft(state, gameIndex, context);
  if (!draft.lockable) {
    return {
      ok: false,
      reason: "issues",
      message: draft.reasons[0] ?? `Game ${gameIndex} is not role-feasible under the configured pools.`,
      issues: [],
    };
  }
  return { ok: true, issues: [] };
}

/** Lock a game through the engine and remember that it is locked. */
export function lockGame(
  state: SeriesState,
  gameIndex: GameIndex,
  context: DraftValidationContext = {},
): SeriesState {
  const eligibility = lockEligibility(state, gameIndex, context);
  if (!eligibility.ok) throw new Error(eligibility.message);
  const game = state.games.find((g) => g.gameIndex === gameIndex);
  if (!game) throw new Error(`Game ${gameIndex} is not part of this ${state.format} series.`);
  const next = lockGamePicks(state, gameIndex, game.plannedPicks, game.opponentPicks, game.priorityBans);
  return { ...next, lockedGames: [...(state.lockedGames ?? []), gameIndex] };
}
