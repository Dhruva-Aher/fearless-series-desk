import { gameBans } from "@/lib/fearless/bans";
import { allChampionIds, resolveChampionId } from "@/lib/data/champions";
import type { SeriesState } from "@/lib/types";
import { isGameLocked, spentForGame } from "./locks";

export type ChampionAvailabilityStatus =
  | "available-now"
  | "selected-by-c9"
  | "selected-by-opponent"
  | "banned-this-game"
  | "spent-earlier"
  | "locked"
  | "unknown-champion";

export interface ChampionAvailability {
  championId: string | null;
  status: ChampionAvailabilityStatus;
  label: string;
  availableNow: boolean;
  availableInFutureIfUnspent: boolean;
}

const LABELS: Record<ChampionAvailabilityStatus, string> = {
  "available-now": "Available now",
  "selected-by-c9": "Selected by C9",
  "selected-by-opponent": "Selected by opponent",
  "banned-this-game": "Banned this game",
  "spent-earlier": "Spent earlier",
  locked: "Game locked",
  "unknown-champion": "Unknown champion",
};

export function championAvailability(
  state: SeriesState,
  rawChampion: string,
  gameIndex: SeriesState["activeGameIndex"] = state.activeGameIndex,
): ChampionAvailability {
  const championId = resolveChampionId(rawChampion) ?? (allChampionIds().includes(rawChampion) ? rawChampion : null);
  if (!championId) {
    return {
      championId: null,
      status: "unknown-champion",
      label: LABELS["unknown-champion"],
      availableNow: false,
      availableInFutureIfUnspent: false,
    };
  }

  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  const spent = new Set(spentForGame(state, gameIndex));
  const locked = isGameLocked(state, gameIndex);
  let status: ChampionAvailabilityStatus = "available-now";
  if (!game) status = "unknown-champion";
  else if (game.plannedPicks.includes(championId)) status = "selected-by-c9";
  else if (game.opponentPicks.includes(championId)) status = "selected-by-opponent";
  else if (gameBans(game).includes(championId)) status = "banned-this-game";
  else if (spent.has(championId)) status = "spent-earlier";
  else if (locked) status = "locked";

  const spentLater = status === "spent-earlier" || status === "selected-by-c9" || status === "selected-by-opponent";
  return {
    championId,
    status,
    label: LABELS[status],
    availableNow: status === "available-now",
    availableInFutureIfUnspent: !spentLater && status !== "unknown-champion",
  };
}
