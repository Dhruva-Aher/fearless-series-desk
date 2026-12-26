import type { GamePlan, SeriesFormat, SeriesState } from "@/lib/types";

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

export function updateGamePlan(
  state: SeriesState,
  gameIndex: 1 | 2 | 3 | 4 | 5,
  patch: Partial<Omit<GamePlan, "gameIndex">>,
): SeriesState {
  return {
    ...state,
    games: state.games.map((g) =>
      g.gameIndex === gameIndex ? { ...g, ...patch } : g,
    ),
  };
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
