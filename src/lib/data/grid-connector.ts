import { championDisplayNames } from "@/lib/data/champions";
import { HISTORICAL_DRAFTS } from "@/lib/data/drafts";
import {
  fetchSeriesState,
  findC9SeriesIds,
  findLolTitleId,
} from "@/lib/grid/client";
import { loadLocalGridDrafts, localGridAvailable } from "@/lib/grid/local-files";
import { mapSeriesStateToDrafts } from "@/lib/grid/map";
import type { HistoricalDraft } from "@/lib/types";

export type ScoutSource = "grid-files" | "grid" | "seed";

export interface ScoutPayload {
  source: ScoutSource;
  provenance: string;
  drafts: HistoricalDraft[];
  championNames: Record<string, string>;
  gridError?: string;
}

function seedDrafts(opponentId: string): HistoricalDraft[] {
  return HISTORICAL_DRAFTS.filter((d) => d.opponentId === opponentId);
}

function seedPayload(opponentId: string, provenance: string, gridError?: string): ScoutPayload {
  return {
    source: "seed",
    provenance,
    drafts: seedDrafts(opponentId),
    championNames: championDisplayNames(),
    gridError,
  };
}

/**
 * GRID connector.
 * Prefer official local JSONL files from the hackathon starter repo, then live
 * Central Data + Series State, then seeded GRID-shaped drafts.
 */
export async function fetchScoutPayload(
  opponentId: string,
): Promise<ScoutPayload> {
  if (localGridAvailable()) {
    try {
      const local = await loadLocalGridDrafts(opponentId);
      if (local && local.drafts.length > 0) {
        return {
          source: "grid-files",
          provenance: `Official GRID event files · ${local.drafts.length} C9 games · local hackathon dataset`,
          drafts: local.drafts,
          championNames: local.championNames,
        };
      }
    } catch (err) {
      if (!process.env.GRID_API_KEY?.trim()) {
        return seedPayload(
          opponentId,
          "Local GRID files could not be read. Using seeded offline drafts so the desk still works.",
          err instanceof Error ? err.message : "Local GRID read failed",
        );
      }
    }
  }

  const apiKey = process.env.GRID_API_KEY?.trim();
  if (!apiKey) {
    return seedPayload(
      opponentId,
      "Seeded offline drafts (GRID-shaped). Clone the official starter beside this repo, or set GRID_API_KEY.",
    );
  }

  try {
    const titleId = await findLolTitleId(apiKey);
    const seriesIds = await findC9SeriesIds(apiKey, titleId, opponentId);
    const drafts: HistoricalDraft[] = [];

    for (const seriesId of seriesIds) {
      const state = await fetchSeriesState(apiKey, seriesId);
      if (!state) continue;
      drafts.push(...mapSeriesStateToDrafts(state, opponentId));
    }

    if (drafts.length === 0) {
      return seedPayload(
        opponentId,
        "GRID connected, but no C9 series drafts mapped for this opponent. Using seeded demo set.",
        "No mapped GRID drafts",
      );
    }

    return {
      source: "grid",
      provenance: `Official GRID drafts · ${drafts.length} games · Central Data + Series State`,
      drafts,
      championNames: championDisplayNames(),
    };
  } catch (err) {
    return seedPayload(
      opponentId,
      "GRID request failed. Using seeded offline drafts so the desk still works.",
      err instanceof Error ? err.message : "GRID request failed",
    );
  }
}

export async function fetchDraftsForOpponent(
  opponentId: string,
): Promise<HistoricalDraft[]> {
  const payload = await fetchScoutPayload(opponentId);
  return payload.drafts;
}

export function dataProvenanceLabel(): string {
  return "Seeded offline drafts (GRID-shaped). Officials-only demo set.";
}
