import type { GamePlan, SeriesState } from "@/lib/types";
import { lockGamePicks } from "./engine";

type GameIndex = GamePlan["gameIndex"];

export function isGameLocked(state: SeriesState, gameIndex: GameIndex): boolean {
  return state.lockedGames?.includes(gameIndex) ?? false;
}

/** Lock a game through the engine and remember that it is locked. */
export function lockGame(state: SeriesState, gameIndex: GameIndex): SeriesState {
  const earlierUnlocked = state.games
    .filter((g) => g.gameIndex < gameIndex)
    .find((g) => !isGameLocked(state, g.gameIndex));
  if (earlierUnlocked) {
    throw new Error(
      `Lock Game ${earlierUnlocked.gameIndex} before Game ${gameIndex}: Fearless games must be locked in order.`,
    );
  }
  const game = state.games.find((g) => g.gameIndex === gameIndex)!;
  const next = lockGamePicks(state, gameIndex, game.plannedPicks, game.opponentPicks, game.priorityBans);
  return { ...next, lockedGames: [...(state.lockedGames ?? []), gameIndex] };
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
