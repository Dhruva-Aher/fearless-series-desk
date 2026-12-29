import { championName } from "@/lib/data/champions";
import type { SeriesState } from "@/lib/types";
import {
  championRestriction,
  toggleGameChampion,
  type ChampionListKey,
} from "./engine";
import { isGameLocked } from "./locks";

export type ActionStatus =
  | "applied"
  | "already-selected"
  | "banned"
  | "spent"
  | "unavailable"
  | "locked"
  | "team-full"
  | "invalid-scenario"
  | "no-state-change";

export interface ActionResult {
  status: ActionStatus;
  state: SeriesState;
  explanation: string;
  changed: boolean;
}

function statusFor(kind: ReturnType<typeof championRestriction>["kind"]): ActionStatus {
  if (kind === "selected") return "already-selected";
  if (kind === "banned") return "banned";
  if (kind === "spent") return "spent";
  if (kind === "locked") return "locked";
  if (kind === "list-full") return "team-full";
  if (kind === "picked-by-c9" || kind === "picked-by-opponent") return "unavailable";
  if (kind === "not-in-series") return "invalid-scenario";
  return "unavailable";
}

export function applyChampionSelection(
  state: SeriesState,
  gameIndex: SeriesState["games"][number]["gameIndex"],
  key: ChampionListKey,
  championId: string,
): ActionResult {
  const game = state.games.find((candidate) => candidate.gameIndex === gameIndex);
  if (!game || !championId) {
    return {
      status: "invalid-scenario",
      state,
      explanation: "That selection is not part of the current series.",
      changed: false,
    };
  }
  if (isGameLocked(state, gameIndex)) {
    return {
      status: "locked",
      state,
      explanation: `Game ${gameIndex} is locked, so ${championName(championId)} was not added.`,
      changed: false,
    };
  }
  const restriction = championRestriction(state, gameIndex, key, championId);
  if (restriction.kind !== "available") {
    const status = statusFor(restriction.kind);
    const reason = status === "banned"
      ? `${championName(championId)} is banned in Game ${gameIndex}.`
      : status === "spent"
        ? `${championName(championId)} was already picked earlier in the series.`
        : status === "already-selected"
          ? `${championName(championId)} is already selected.`
          : status === "team-full"
            ? `Game ${gameIndex} already has a full list for that side.`
            : `${championName(championId)} is unavailable for that selection.`;
    return { status, state, explanation: `${reason} The board was left unchanged.`, changed: false };
  }
  const next = toggleGameChampion(state, gameIndex, key, championId);
  const nextGame = next.games.find((candidate) => candidate.gameIndex === gameIndex);
  const applied = Boolean(nextGame?.[key].includes(championId));
  if (!applied) {
    return {
      status: "no-state-change",
      state,
      explanation: `${championName(championId)} was not added. The board was left unchanged.`,
      changed: false,
    };
  }
  return {
    status: "applied",
    state: next,
    explanation: `${championName(championId)} was added.`,
    changed: true,
  };
}
