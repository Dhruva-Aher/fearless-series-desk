import { gameBans } from "@/lib/fearless/bans";
import type { GamePlan, SeriesFormat, SeriesState } from "@/lib/types";

type GameIndex = GamePlan["gameIndex"];
export type ChampionListKey = "plannedPicks" | "opponentPicks" | "priorityBans";
/** Lists the draft board edits, including the observed (historical) opponent bans. */
export type BoardListKey = ChampionListKey | "opponentBans";
export type RecommendationAction = "ban" | "expect-pick" | "expect-ban";

export type ChampionRestriction =
  | { kind: "not-in-series" }
  | { kind: "selected" }
  | { kind: "locked" }
  | { kind: "spent" }
  | { kind: "banned" }
  | { kind: "picked-by-c9" }
  | { kind: "picked-by-opponent" }
  | { kind: "list-full"; current: number; max: number }
  | { kind: "available" };

/** A finalized professional draft has five picks per team. */
export const PICKS_PER_TEAM = 5;
export const MAX_PRIORITY_BANS = 5;

export function maxGames(format: SeriesFormat): 3 | 5 {
  return format === "Bo3" ? 3 : 5;
}

export function createEmptySeries(input: {
  format: SeriesFormat;
  opponentId: string;
  patch: string;
}): SeriesState {
  const games: GamePlan[] = [];
  const n = maxGames(input.format);
  for (let i = 1; i <= n; i++) {
    games.push({
      gameIndex: i as 1 | 2 | 3 | 4 | 5,
      priorityBans: [],
      plannedPicks: [],
      opponentPicks: [],
      winCondition: "",
      notes: "",
      branchIfDenied: [],
    });
  }
  return {
    format: input.format,
    opponentId: input.opponentId,
    patch: input.patch,
    spentChampions: [],
    games,
    activeGameIndex: 1,
  };
}

/** Fearless rule: any champion picked in a series game is spent for all later games. */
export function isChampionAvailable(
  championId: string,
  spentChampions: string[],
): boolean {
  return !spentChampions.includes(championId);
}

function isLocked(state: SeriesState, gameIndex: GameIndex): boolean {
  return state.lockedGames?.includes(gameIndex) ?? false;
}

/**
 * Explains whether a champion can be added to one list in the current draft.
 * A selection already in that list remains removable; callers apply locked
 * state separately to keep the reason precise while preserving inspection.
 */
export function championRestriction(
  state: SeriesState,
  gameIndex: GameIndex,
  key: BoardListKey,
  championId: string,
): ChampionRestriction {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game) return { kind: "not-in-series" };
  const list = game[key] ?? [];
  if (list.includes(championId)) return { kind: "selected" };
  if (key === "opponentBans") {
    // An observation, so locked games stay editable; only earlier picks and this game's picks block it.
    const usedEarlier = state.games
      .filter((g) => g.gameIndex < gameIndex && isLocked(state, g.gameIndex))
      .some((g) => [...g.plannedPicks, ...g.opponentPicks].includes(championId));
    if (usedEarlier) return { kind: "spent" };
    if (game.plannedPicks.includes(championId)) return { kind: "picked-by-c9" };
    if (game.opponentPicks.includes(championId)) return { kind: "picked-by-opponent" };
    if (list.length >= MAX_PRIORITY_BANS) return { kind: "list-full", current: list.length, max: MAX_PRIORITY_BANS };
    return { kind: "available" };
  }
  if (isLocked(state, gameIndex)) return { kind: "locked" };
  if (!isChampionAvailable(championId, state.spentChampions)) return { kind: "spent" };
  // A recorded opponent ban removes the champion from every list, including ours to ban.
  if ((game.opponentBans ?? []).includes(championId)
    || (key !== "priorityBans" && game.priorityBans.includes(championId))) {
    return { kind: "banned" };
  }
  if (key !== "plannedPicks" && game.plannedPicks.includes(championId)) {
    return { kind: "picked-by-c9" };
  }
  if (key !== "opponentPicks" && game.opponentPicks.includes(championId)) {
    return { kind: "picked-by-opponent" };
  }

  const max = key === "priorityBans" ? MAX_PRIORITY_BANS : PICKS_PER_TEAM;
  if (list.length >= max) {
    return { kind: "list-full", current: list.length, max };
  }
  return { kind: "available" };
}

/**
 * True only when the champion remains a legal candidate for this actionable
 * call in the current draft. Opponent ban predictions are not limited by our
 * own ban-list capacity, but cannot contradict a current pick or ban.
 */
export function isRecommendationEligible(
  state: SeriesState,
  gameIndex: GameIndex,
  action: RecommendationAction,
  championId: string,
): boolean {
  if (isLocked(state, gameIndex)) return false;
  const key: ChampionListKey =
    action === "ban"
      ? "priorityBans"
      : action === "expect-pick"
        ? "opponentPicks"
        : "priorityBans";
  const restriction = championRestriction(state, gameIndex, key, championId);
  return restriction.kind === "available" ||
    (action === "expect-ban" && restriction.kind === "list-full");
}

export function spendChampions(
  spent: string[],
  picks: string[],
): string[] {
  const next = new Set(spent);
  for (const id of picks) {
    if (id) next.add(id);
  }
  return Array.from(next);
}

/**
 * Lock a completed game's picks into Fearless spent pool and advance active game.
 * Both sides' picks spend. Bans do NOT spend champions.
 */
export function lockGamePicks(
  state: SeriesState,
  gameIndex: 1 | 2 | 3 | 4 | 5,
  ourPicks: string[],
  opponentPicks: string[] = [],
  priorityBans: string[] = [],
): SeriesState {
  if (isLocked(state, gameIndex)) {
    throw new Error(`Game ${gameIndex} is already locked`);
  }
  const uniqueOurs = Array.from(new Set(ourPicks.filter(Boolean)));
  const uniqueTheirs = Array.from(new Set(opponentPicks.filter(Boolean)));
  const overlap = uniqueOurs.filter((id) => uniqueTheirs.includes(id));
  if (overlap.length > 0) {
    throw new Error(
      `Draft collision in G${gameIndex}: ${overlap.join(", ")} cannot be picked by both sides`,
    );
  }

  const observed = state.games.find((g) => g.gameIndex === gameIndex)?.opponentBans ?? [];
  const observedPicked = [...uniqueOurs, ...uniqueTheirs].filter((id) => observed.includes(id));
  if (observedPicked.length > 0) {
    throw new Error(
      `Draft collision in G${gameIndex}: ${observedPicked.join(", ")} was banned by the opponent and cannot be picked`,
    );
  }

  const bannedTwice = priorityBans.filter((id) => observed.includes(id));
  if (bannedTwice.length > 0) {
    throw new Error(`Draft collision in G${gameIndex}: ${bannedTwice.join(", ")} cannot be banned by both teams`);
  }

  const banSet = new Set(priorityBans.filter(Boolean));
  const bannedButPicked = [...uniqueOurs, ...uniqueTheirs].filter((id) => banSet.has(id));
  if (bannedButPicked.length > 0) {
    throw new Error(
      `Draft collision in G${gameIndex}: ${Array.from(new Set(bannedButPicked)).join(", ")} cannot be both a priority ban and a pick`,
    );
  }

  for (const ban of banSet) {
    if (!isChampionAvailable(ban, state.spentChampions)) {
      throw new Error(
        `Fearless violation: ${ban} is already spent and cannot be banned in G${gameIndex}`,
      );
    }
  }

  const uniquePicks = [...uniqueOurs, ...uniqueTheirs];
  for (const pick of uniquePicks) {
    if (!isChampionAvailable(pick, state.spentChampions)) {
      throw new Error(
        `Fearless violation: ${pick} is already spent and cannot be picked in G${gameIndex}`,
      );
    }
  }

  const spentChampions = spendChampions(state.spentChampions, uniquePicks);
  const max = maxGames(state.format);
  const nextIndex = Math.min(gameIndex + 1, max) as 1 | 2 | 3 | 4 | 5;

  const games = state.games.map((g) => {
    if (g.gameIndex !== gameIndex) return g;
    return { ...g, plannedPicks: uniqueOurs, opponentPicks: uniqueTheirs };
  });

  return {
    ...state,
    spentChampions,
    games,
    activeGameIndex: gameIndex < max ? nextIndex : gameIndex,
  };
}

/** Locked games are immutable: edits to them return the original state unchanged. */
export function updateGamePlan(
  state: SeriesState,
  gameIndex: 1 | 2 | 3 | 4 | 5,
  patch: Partial<Omit<GamePlan, "gameIndex">>,
): SeriesState {
  if (isLocked(state, gameIndex)) return state;
  return {
    ...state,
    games: state.games.map((g) =>
      g.gameIndex === gameIndex ? { ...g, ...patch } : g,
    ),
  };
}

/**
 * Add or remove one champion from a game's bans or picks. Removal is always
 * allowed on an editable game; additions are rejected (state returned
 * unchanged) when the champion is spent, already used elsewhere in the same
 * game, or the list is full.
 */
export function toggleGameChampion(
  state: SeriesState,
  gameIndex: GameIndex,
  key: BoardListKey,
  championId: string,
): SeriesState {
  const game = state.games.find((g) => g.gameIndex === gameIndex);
  if (key === "opponentBans") return toggleObservedOpponentBan(state, gameIndex, championId);
  if (!game || !championId || isLocked(state, gameIndex)) return state;

  const current = game[key];
  if (current.includes(championId)) {
    return updateGamePlan(state, gameIndex, {
      [key]: current.filter((id) => id !== championId),
    });
  }
  if (championRestriction(state, gameIndex, key, championId).kind !== "available") return state;
  return updateGamePlan(state, gameIndex, { [key]: [...current, championId] });
}

/**
 * Record or remove a ban the opponent actually made. This is an observation, so
 * it stays editable after a game is locked; it never spends a champion.
 */
export function toggleObservedOpponentBan(
  state: SeriesState,
  gameIndex: GameIndex,
  championId: string,
): SeriesState {
  const game = state.games.find((g) => g.gameIndex === gameIndex);
  if (!game || !championId) return state;
  const current = game.opponentBans ?? [];
  let next: string[];
  if (current.includes(championId)) {
    next = current.filter((id) => id !== championId);
  } else {
    if (championRestriction(state, gameIndex, "opponentBans", championId).kind !== "available") return state;
    next = [...current, championId];
  }
  return {
    ...state,
    // A champion is banned once per game: what the opponent actually did replaces our plan to ban it.
    games: state.games.map((g) => (g.gameIndex === gameIndex
      ? { ...g, opponentBans: next, priorityBans: g.priorityBans.filter((id) => !next.includes(id)) }
      : g)),
  };
}

/**
 * Add a "if X is denied, play Y" branch. Rejected (state unchanged) when the
 * game is locked, X is not a planned C9 pick, X already has a branch, or Y is
 * spent or already banned/picked in this game.
 */
export function addDenialBranch(
  state: SeriesState,
  gameIndex: GameIndex,
  denied: string,
  replaceWith: string,
): SeriesState {
  const game = state.games.find((g) => g.gameIndex === gameIndex);
  if (!game || isLocked(state, gameIndex)) return state;
  if (!denied || !replaceWith || denied === replaceWith) return state;
  if (!game.plannedPicks.includes(denied)) return state;
  if (game.branchIfDenied.some((b) => b.denied === denied)) return state;
  if (game.branchIfDenied.some((b) => b.replaceWith === replaceWith)) return state;
  const usedInGame = [...game.plannedPicks, ...game.opponentPicks, ...gameBans(game)];
  if (usedInGame.includes(replaceWith)) return state;
  if (!isChampionAvailable(replaceWith, state.spentChampions)) return state;
  return updateGamePlan(state, gameIndex, {
    branchIfDenied: [...game.branchIfDenied, { denied, replaceWith }],
  });
}

export function removeDenialBranch(
  state: SeriesState,
  gameIndex: GameIndex,
  denied: string,
  replaceWith: string,
): SeriesState {
  const game = state.games.find((g) => g.gameIndex === gameIndex);
  if (!game) return state;
  return updateGamePlan(state, gameIndex, {
    branchIfDenied: game.branchIfDenied.filter(
      (b) => !(b.denied === denied && b.replaceWith === replaceWith),
    ),
  });
}

/** True when any game holds coach input that a series reset would discard. */
export function hasPlanContent(state: SeriesState): boolean {
  return (
    (state.lockedGames?.length ?? 0) > 0 ||
    state.games.some(
      (g) =>
        g.priorityBans.length > 0 ||
        (g.opponentBans?.length ?? 0) > 0 ||
        g.plannedPicks.length > 0 ||
        g.opponentPicks.length > 0 ||
        g.branchIfDenied.length > 0 ||
        g.winCondition.trim() !== "" ||
        g.notes.trim() !== "",
    )
  );
}

/** Planned picks that collide with spent pool (coach error before lock). */
export function poolStressForPlan(
  plannedPicks: string[],
  spentChampions: string[],
): string[] {
  return plannedPicks.filter((id) => !isChampionAvailable(id, spentChampions));
}

/**
 * Apply branch replacements when a planned pick is denied (banned or spent).
 */
export function resolveBranches(
  plan: GamePlan,
  denied: string[],
): { picks: string[]; applied: Array<{ denied: string; replaceWith: string }> } {
  const deniedSet = new Set(denied);
  const applied: Array<{ denied: string; replaceWith: string }> = [];
  const picks = plan.plannedPicks.map((pick) => {
    if (!deniedSet.has(pick)) return pick;
    const branch = plan.branchIfDenied.find((b) => b.denied === pick);
    if (!branch) return pick;
    applied.push(branch);
    return branch.replaceWith;
  });
  return { picks, applied };
}

export function availableChampionIds(
  allChampionIds: string[],
  spentChampions: string[],
): string[] {
  const spent = new Set(spentChampions);
  return allChampionIds.filter((id) => !spent.has(id));
}
