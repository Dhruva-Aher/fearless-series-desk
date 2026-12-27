import type { GamePlan, SeriesFormat, SeriesState } from "@/lib/types";

type GameIndex = GamePlan["gameIndex"];
export type ChampionListKey = "plannedPicks" | "opponentPicks" | "priorityBans";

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
  key: ChampionListKey,
  championId: string,
): SeriesState {
  const game = state.games.find((g) => g.gameIndex === gameIndex);
  if (!game || !championId || isLocked(state, gameIndex)) return state;

  const current = game[key];
  if (current.includes(championId)) {
    return updateGamePlan(state, gameIndex, {
      [key]: current.filter((id) => id !== championId),
    });
  }

  const max = key === "priorityBans" ? MAX_PRIORITY_BANS : PICKS_PER_TEAM;
  const usedElsewhere = (["plannedPicks", "opponentPicks", "priorityBans"] as const)
    .filter((other) => other !== key)
    .some((other) => game[other].includes(championId));
  if (
    current.length >= max ||
    usedElsewhere ||
    !isChampionAvailable(championId, state.spentChampions)
  ) {
    return state;
  }
  return updateGamePlan(state, gameIndex, { [key]: [...current, championId] });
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
  const usedInGame = [...game.plannedPicks, ...game.opponentPicks, ...game.priorityBans];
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
