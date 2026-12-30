import type { CompactEvidenceTable } from "@/lib/analytics/evidence";

/**
 * Cell-level suppression for the compact evidence tuples:
 * [pickCount, pickUnavailable, banCount, banUnavailable, preDraftUnavailable,
 *  pickSeries, pickSeriesUnavailable, banSeries, banSeriesUnavailable].
 *
 * A selection count below the minimum is withheld together with its dependants:
 * it is published with zero opportunities, which readers treat as unknown,
 * never as a zero rate.
 */
const TARGETS = [
  { count: 0, unavailable: 1, series: 5, seriesUnavailable: 6 },
  { count: 2, unavailable: 3, series: 7, seriesUnavailable: 8 },
] as const;
const PRE_DRAFT_UNAVAILABLE = 4;

type Target = (typeof TARGETS)[number];

function withhold(tuple: number[], target: Target, table: CompactEvidenceTable) {
  tuple[target.count] = 0;
  tuple[target.unavailable] = table.draftCount;
  tuple[target.series] = 0;
  tuple[target.seriesUnavailable] = table.seriesCount;
}

const isWithheld = (tuple: readonly number[], target: Target, table: CompactEvidenceTable) =>
  table.draftCount > 0 && tuple[target.unavailable] === table.draftCount;

export function suppressCells(table: CompactEvidenceTable, min: number): CompactEvidenceTable {
  const small = (value: number) => value > 0 && value < min;
  const byChampion: CompactEvidenceTable["byChampion"] = {};
  for (const [championId, source] of Object.entries(table.byChampion ?? {})) {
    const tuple = [...source];
    for (const target of TARGETS) {
      // Small "unavailable" tallies count earlier-game picks; round them away.
      if (small(tuple[target.unavailable])) tuple[target.unavailable] = 0;
      if (small(tuple[target.seriesUnavailable])) tuple[target.seriesUnavailable] = 0;
      if (small(tuple[target.count])) withhold(tuple, target, table);
      else if (small(tuple[target.series])) {
        tuple[target.series] = 0;
        tuple[target.seriesUnavailable] = table.seriesCount;
      }
    }
    if (small(tuple[PRE_DRAFT_UNAVAILABLE])) tuple[PRE_DRAFT_UNAVAILABLE] = 0;
    byChampion[championId] = tuple;
  }
  return { ...table, byChampion };
}

/**
 * Stop a withheld value being recovered by subtracting disjoint child scopes
 * from their parent: a withheld parent withholds every child, and the parent
 * minus the published children must be zero or at least `min`.
 */
export function suppressAgainstParent(
  parent: CompactEvidenceTable,
  children: CompactEvidenceTable[],
  min: number,
): CompactEvidenceTable[] {
  const next = children.map((child) => ({
    ...child,
    byChampion: Object.fromEntries(
      Object.entries(child.byChampion).map(([id, tuple]) => [id, [...tuple]]),
    ) as Record<string, number[]>,
  }));
  for (const [championId, parentTuple] of Object.entries(parent.byChampion)) {
    for (const target of TARGETS) {
      const published = next.filter((child) => {
        const tuple = child.byChampion[championId];
        return tuple && !isWithheld(tuple, target, child);
      });
      if (isWithheld(parentTuple, target, parent)) {
        for (const child of published) withhold(child.byChampion[championId], target, child);
        continue;
      }
      const nonZero = published
        .filter((child) => child.byChampion[championId][target.count] > 0)
        .sort((a, b) => a.byChampion[championId][target.count] - b.byChampion[championId][target.count]);
      let residual = parentTuple[target.count]
        - nonZero.reduce((sum, child) => sum + child.byChampion[championId][target.count], 0);
      while (residual > 0 && residual < min && nonZero.length > 0) {
        const child = nonZero.shift()!;
        residual += child.byChampion[championId][target.count];
        withhold(child.byChampion[championId], target, child);
      }
    }
  }
  return next;
}
