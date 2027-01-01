import { championName } from "@/lib/data/champions";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole } from "@/lib/types";

/** A coach's own judgement. Nothing here is inferred from match data. */
export type Readiness = "ready" | "practice" | "unplayable";
export type ReadinessRecord = Readonly<Record<string, Readiness>>;

export const READINESS_STORAGE_KEY = "fearless-series-desk:readiness:v2";

export function readinessKey(championId: string, role: CompetitiveRole): string {
  return `${championId}:${role}`;
}

/**
 * The role pools the solver is allowed to use. An unplayable champion-role is
 * gone; one needing practice is gone unless the plan assumes that practice.
 * Unanswered champion-roles stay in, and are reported as unconfirmed.
 * Role matching then decides legality, so one flex champion never covers two roles.
 * `established` champions are already committed to earlier games: they cannot
 * appear in a later lineup, and readiness is not asked about them again.
 */
export function effectivePools(
  pools: RolePools,
  record: ReadinessRecord,
  prepared: ReadonlySet<string> = new Set(),
  established: ReadonlySet<string> = new Set(),
): RolePools {
  const usable = (role: CompetitiveRole) =>
    pools[role].filter((championId) => {
      if (established.has(championId)) return true;
      const key = readinessKey(championId, role);
      const answer = record[key];
      return answer !== "unplayable" && (answer !== "practice" || prepared.has(key));
    });
  return {
    top: usable("top"),
    jungle: usable("jungle"),
    mid: usable("mid"),
    bot: usable("bot"),
    support: usable("support"),
  };
}

/** One sentence saying which answers are shaping the results, or null if none are. */
export function describeReadiness(record: ReadinessRecord, assumed: readonly string[]): string | null {
  const named = (keys: readonly string[]) =>
    keys.map((key) => { const [championId, role] = key.split(":"); return `${championName(championId)} ${role}`; }).join(", ");
  const answered = Object.keys(record).sort();
  const excluded = answered.filter((key) => record[key] === "unplayable" || (record[key] === "practice" && !assumed.includes(key)));
  const practising = answered.filter((key) => record[key] === "practice" && assumed.includes(key));
  const parts = [
    excluded.length ? `Readiness applied: excluding ${named(excluded)}.` : "",
    practising.length ? `Conditional on practice: ${named(practising)}.` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

/** Answers belong to the role pools they were given for. */
export function poolFingerprint(pools: RolePools): string {
  const text = COMPETITIVE_ROLES.map((role) => `${role}=${[...pools[role]].sort().join(",")}`).join(";");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

function storedRecords(storage: Pick<Storage, "getItem">): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(READINESS_STORAGE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { ...parsed } : {};
  } catch {
    return {};
  }
}

export function loadReadiness(storage: Pick<Storage, "getItem">, fingerprint: string): ReadinessRecord {
  const stored = storedRecords(storage)[fingerprint];
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored).filter(
      (entry): entry is [string, Readiness] =>
        entry[1] === "ready" || entry[1] === "practice" || entry[1] === "unplayable",
    ),
  );
}

export function saveReadiness(
  storage: Pick<Storage, "getItem" | "setItem">,
  fingerprint: string,
  record: ReadinessRecord,
): void {
  try {
    storage.setItem(READINESS_STORAGE_KEY, JSON.stringify({ ...storedRecords(storage), [fingerprint]: record }));
  } catch {
    // Storage can be full or blocked; the answers still hold for this visit.
  }
}
