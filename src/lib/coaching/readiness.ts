import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { RepairEdit } from "@/lib/strategy/apply-repair";
import type { CompetitiveRole } from "@/lib/types";

/** A coach's own judgement. Nothing here is inferred from match data. */
export type Readiness = "ready" | "practice" | "unplayable";
export type ReadinessRecord = Readonly<Record<string, Readiness>>;

export const READINESS_STORAGE_KEY = "fearless-series-desk:readiness:v1";

export interface ReadinessCheck {
  key: string;
  championId: string;
  role: CompetitiveRole;
  /** "swap-in" is picked instead in the earlier game; "held" is saved for a later one. */
  use: "swap-in" | "held";
}

export function readinessKey(championId: string, role: CompetitiveRole): string {
  return `${championId}:${role}`;
}

/** Every champion and role a repair relies on, according to the configured pools. */
export function readinessChecks(edit: RepairEdit, pools: RolePools): ReadinessCheck[] {
  const checks = (championId: string, use: ReadinessCheck["use"]) =>
    COMPETITIVE_ROLES.filter((role) => pools[role].includes(championId)).map((role) => ({
      key: readinessKey(championId, role),
      championId,
      role,
      use,
    }));
  return [...checks(edit.incomingChampionId, "swap-in"), ...checks(edit.outgoingChampionId, "held")];
}

export type ReadinessVerdict = "unplayable" | "unchecked" | "practice" | "ready";

/**
 * One role is enough for each champion: a flex pick only has to be playable
 * somewhere. The repair is as weak as its weaker champion.
 */
export function readinessVerdict(checks: readonly ReadinessCheck[], record: ReadinessRecord): ReadinessVerdict {
  const order: ReadinessVerdict[] = ["unplayable", "unchecked", "practice", "ready"];
  const best = new Map<string, number>();
  for (const check of checks) {
    const rank = order.indexOf(record[check.key] ?? "unchecked");
    best.set(check.championId, Math.max(best.get(check.championId) ?? 0, rank));
  }
  return best.size === 0 ? "unchecked" : order[Math.min(...best.values())];
}

export function loadReadiness(storage: Pick<Storage, "getItem">): ReadinessRecord {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(READINESS_STORAGE_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, Readiness] =>
          entry[1] === "ready" || entry[1] === "practice" || entry[1] === "unplayable",
      ),
    );
  } catch {
    return {};
  }
}

export function saveReadiness(storage: Pick<Storage, "setItem">, record: ReadinessRecord): void {
  try {
    storage.setItem(READINESS_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Storage can be full or blocked; the answers still hold for this visit.
  }
}
