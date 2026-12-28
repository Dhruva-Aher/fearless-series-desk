import { allChampionIds, championIdFromName, championName } from "@/lib/data/champions";
import type { CompetitiveRole } from "@/lib/types";
import type { RolePools } from "./feasibility";

export const COACH_POOL_STORAGE_KEY = "fearless-series-desk:coach-role-pools:v1";
const STORAGE_VERSION = 1;

function compactChampionName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function resolveKnownChampionId(value: string, knownChampionIds: readonly string[]): string {
  const normalizedId = championIdFromName(value);
  if (knownChampionIds.includes(normalizedId)) return normalizedId;
  const compact = compactChampionName(value);
  return knownChampionIds.find((id) => compactChampionName(championName(id)) === compact) ?? normalizedId;
}

export interface CoachPoolParseResult {
  pools: RolePools | null;
  unknownNames: string[];
}

export function parseCoachPoolText(
  input: Record<CompetitiveRole, string>,
  knownChampionIds: readonly string[] = allChampionIds(),
): CoachPoolParseResult {
  const known = new Set(knownChampionIds);
  const pools: Record<CompetitiveRole, string[]> = {
    top: [],
    jungle: [],
    mid: [],
    bot: [],
    support: [],
  };
  const unknownNames = new Set<string>();

  for (const role of Object.keys(pools) as CompetitiveRole[]) {
    const rawIds = input[role]
      .split(/[\n,]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    for (const rawId of rawIds) {
      const championId = resolveKnownChampionId(rawId, knownChampionIds);
      if (!known.has(championId)) {
        unknownNames.add(rawId);
        continue;
      }
      pools[role].push(championId);
    }
    pools[role] = Array.from(new Set(pools[role])).sort((a, b) => a.localeCompare(b));
  }

  return {
    pools: unknownNames.size === 0 ? pools : null,
    unknownNames: Array.from(unknownNames).sort((a, b) => a.localeCompare(b)),
  };
}

export function formatCoachPoolText(pools: RolePools): Record<CompetitiveRole, string> {
  return {
    top: pools.top.join(", "),
    jungle: pools.jungle.join(", "),
    mid: pools.mid.join(", "),
    bot: pools.bot.join(", "),
    support: pools.support.join(", "),
  };
}

export function loadCoachRolePools(storage: Pick<Storage, "getItem">): RolePools | null {
  try {
    const raw = storage.getItem(COACH_POOL_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      Reflect.get(parsed, "version") !== STORAGE_VERSION
    ) {
      return null;
    }
    const rawPools: unknown = Reflect.get(parsed, "pools");
    if (!rawPools || typeof rawPools !== "object" || Array.isArray(rawPools)) return null;
    const text: Record<CompetitiveRole, string> = {
      top: "",
      jungle: "",
      mid: "",
      bot: "",
      support: "",
    };
    for (const role of ["top", "jungle", "mid", "bot", "support"] as const) {
      const value: unknown = Reflect.get(rawPools, role);
      if (!Array.isArray(value) || !value.every((championId) => typeof championId === "string")) {
        return null;
      }
      text[role] = value.join(",");
    }
    return parseCoachPoolText(text).pools;
  } catch {
    return null;
  }
}

export function saveCoachRolePools(
  storage: Pick<Storage, "setItem">,
  pools: RolePools,
): boolean {
  try {
    storage.setItem(
      COACH_POOL_STORAGE_KEY,
      JSON.stringify({ version: STORAGE_VERSION, pools }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearCoachRolePools(storage: Pick<Storage, "removeItem">): boolean {
  try {
    storage.removeItem(COACH_POOL_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}