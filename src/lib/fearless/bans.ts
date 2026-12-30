import type { GamePlan } from "@/lib/types";

/**
 * Every champion banned in one game: our planned bans plus the opponent bans the
 * coach recorded. Neither team may pick any of them in that game. Bans never
 * spend a champion for later games.
 */
export function gameBans(game: Pick<GamePlan, "priorityBans" | "opponentBans">): string[] {
  return [...new Set([...game.priorityBans, ...(game.opponentBans ?? [])])];
}
