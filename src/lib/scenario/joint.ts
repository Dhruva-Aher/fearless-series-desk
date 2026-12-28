import type { CompetitiveRole } from "@/lib/types";
import { COMPETITIVE_ROLES, type RolePools } from "./feasibility";

export type JointTeam = "c9" | "opponent";

export interface JointSlot {
  team: JointTeam;
  /** Absolute series game index, not an offset. */
  gameIndex: number;
  role: CompetitiveRole;
}

export interface JointAssignment extends JointSlot {
  championId: string;
}

export interface TeamCoverageRange {
  /** Fewest slots this team covers in any maximum joint assignment. */
  min: number;
  /** Most slots this team covers in any maximum joint assignment. */
  max: number;
  coveredInExample: number;
}

export interface HallWitness {
  team: JointTeam | "both";
  slots: JointSlot[];
  championIds: string[];
  shortage: number;
}

export interface JointFeasibilityInput {
  c9Pools: RolePools;
  /** null means opponent role information is unavailable. */
  opponentPools: RolePools | null;
  /** Future series game indexes to cover, e.g. [2, 3] for a Bo3 after Game 1. */
  futureGameIndexes: readonly number[];
  unavailableChampionIds?: readonly string[];
  /**
   * Champions a team plans to pick in a future game. A reserved champion may
   * only fill that team's slot in that game, so a champion both teams plan
   * for the same series is contested.
   */
  reservedPicks?: ReadonlyArray<{ team: JointTeam; gameIndex: number; championId: string }>;
}

export interface JointFeasibilityResult {
  status: "complete" | "opponent-unknown";
  futureGameIndexes: number[];
  totalSlots: number;
  maxCoveredSlots: number;
  uncoveredSlots: number;
  feasible: boolean;
  c9: TeamCoverageRange;
  opponent: TeamCoverageRange | null;
  /** Independent upper bound: the team matched alone, ignoring the other team. */
  c9Independent: number;
  opponentIndependent: number | null;
  assignments: JointAssignment[];
  contestedChampionIds: string[];
  criticalChampionIds: string[];
  witnesses: HallWitness[];
  explanations: string[];
  objective: string;
}

interface Graph {
  slots: JointSlot[];
  candidates: string[][];
  champions: string[];
}

function livePools(pools: RolePools, unavailable: ReadonlySet<string>): Record<CompetitiveRole, string[]> {
  return Object.fromEntries(
    COMPETITIVE_ROLES.map((role) => [
      role,
      Array.from(new Set(pools[role] ?? []))
        .filter((id) => id && !unavailable.has(id))
        .sort((a, b) => a.localeCompare(b)),
    ]),
  ) as Record<CompetitiveRole, string[]>;
}

function buildGraph(
  teams: Array<{ team: JointTeam; pools: Record<CompetitiveRole, string[]> }>,
  futureGameIndexes: readonly number[],
  reserved: JointFeasibilityInput["reservedPicks"],
  unavailable: ReadonlySet<string>,
): Graph {
  const slots: JointSlot[] = [];
  for (const gameIndex of futureGameIndexes) {
    for (const { team } of teams) {
      for (const role of COMPETITIVE_ROLES) slots.push({ team, gameIndex, role });
    }
  }
  const champions: string[] = [];
  const candidates = slots.map((slot) => {
    const team = teams.find((entry) => entry.team === slot.team)!;
    const own = new Set(team.pools[slot.role]);
    for (const pick of reserved ?? []) {
      if (!pick.championId || unavailable.has(pick.championId)) continue;
      if (pick.team === slot.team && pick.gameIndex === slot.gameIndex) own.add(pick.championId);
      else own.delete(pick.championId);
    }
    const list = Array.from(own).sort((a, b) => a.localeCompare(b));
    for (const id of list) if (!champions.includes(id)) champions.push(id);
    return list;
  });
  return { slots, candidates, champions };
}

function championIndex(graph: Graph, championId: string): number {
  return graph.champions.indexOf(championId);
}

/** Maximum matching. Returns the champion index assigned to each slot, or -1. */
function maximumMatching(graph: Graph): number[] {
  const owner = new Array<number>(graph.champions.length).fill(-1);
  const assigned = new Array<number>(graph.slots.length).fill(-1);

  function augment(slot: number, seen: boolean[]): boolean {
    for (const id of graph.candidates[slot]) {
      const champ = championIndex(graph, id);
      if (seen[champ]) continue;
      seen[champ] = true;
      if (owner[champ] === -1 || augment(owner[champ], seen)) {
        owner[champ] = slot;
        assigned[slot] = champ;
        return true;
      }
    }
    return false;
  }

  for (let slot = 0; slot < graph.slots.length; slot += 1) {
    augment(slot, new Array<boolean>(graph.champions.length).fill(false));
  }
  return assigned;
}

function owners(graph: Graph, assigned: number[]): number[] {
  const owner = new Array<number>(graph.champions.length).fill(-1);
  assigned.forEach((champ, slot) => {
    if (champ !== -1) owner[champ] = slot;
  });
  return owner;
}

function covered(graph: Graph, assigned: number[], team?: JointTeam): number {
  return assigned.filter((champ, slot) => champ !== -1 && (!team || graph.slots[slot].team === team)).length;
}

interface FlowEdge {
  to: number;
  cap: number;
  cost: number;
  rev: number;
}

/**
 * Maximum flow of minimum cost. Slot costs make one team cheaper, so among
 * maximum assignments the solver prefers that team. Graphs here are small.
 */
function minCostMatching(graph: Graph, slotCost: (team: JointTeam) => number): number[] {
  const slotCount = graph.slots.length;
  const champCount = graph.champions.length;
  const source = 0;
  const sink = 1 + slotCount + champCount;
  const nodes: FlowEdge[][] = Array.from({ length: sink + 1 }, () => []);

  function add(from: number, to: number, cost: number) {
    nodes[from].push({ to, cap: 1, cost, rev: nodes[to].length });
    nodes[to].push({ to: from, cap: 0, cost: -cost, rev: nodes[from].length - 1 });
  }

  for (let slot = 0; slot < slotCount; slot += 1) {
    add(source, 1 + slot, slotCost(graph.slots[slot].team));
    for (const id of graph.candidates[slot]) add(1 + slot, 1 + slotCount + championIndex(graph, id), 0);
  }
  for (let champ = 0; champ < champCount; champ += 1) add(1 + slotCount + champ, sink, 0);

  for (;;) {
    const dist = new Array<number>(nodes.length).fill(Infinity);
    const prevNode = new Array<number>(nodes.length).fill(-1);
    const prevEdge = new Array<number>(nodes.length).fill(-1);
    dist[source] = 0;
    const queue = [source];
    const queued = new Set<number>([source]);
    while (queue.length > 0) {
      const node = queue.shift()!;
      queued.delete(node);
      nodes[node].forEach((edge, index) => {
        if (edge.cap <= 0 || dist[node] + edge.cost >= dist[edge.to]) return;
        dist[edge.to] = dist[node] + edge.cost;
        prevNode[edge.to] = node;
        prevEdge[edge.to] = index;
        if (!queued.has(edge.to)) {
          queue.push(edge.to);
          queued.add(edge.to);
        }
      });
    }
    if (!Number.isFinite(dist[sink])) break;
    for (let node = sink; node !== source; node = prevNode[node]) {
      const edge = nodes[prevNode[node]][prevEdge[node]];
      edge.cap -= 1;
      nodes[node][edge.rev].cap += 1;
    }
  }

  const assigned = new Array<number>(slotCount).fill(-1);
  for (let slot = 0; slot < slotCount; slot += 1) {
    for (const edge of nodes[1 + slot]) {
      const champNode = edge.to - 1 - slotCount;
      if (champNode >= 0 && champNode < champCount && edge.cap === 0) {
        assigned[slot] = champNode;
      }
    }
  }
  return assigned;
}

function preferredMatching(graph: Graph, team: JointTeam): number[] {
  return minCostMatching(graph, (slotTeam) => (slotTeam === team ? 0 : 1));
}

function teamBound(graph: Graph, team: JointTeam, direction: "min" | "max"): number {
  if (direction === "max") return covered(graph, preferredMatching(graph, team), team);
  const other: JointTeam = team === "c9" ? "opponent" : "c9";
  return covered(graph, preferredMatching(graph, other), team);
}

/** Move coverage from one team to the other without reducing the matching size. */
function rebalance(graph: Graph, assigned: number[], from: JointTeam, targetFrom: number): number[] {
  const next = [...assigned];
  for (let guard = 0; guard < graph.slots.length; guard += 1) {
    if (covered(graph, next, from) <= targetFrom) break;
    const owner = owners(graph, next);
    let moved = false;
    for (let start = 0; start < graph.slots.length && !moved; start += 1) {
      if (graph.slots[start].team !== from || next[start] === -1) continue;
      const parent = new Map<number, number>();
      const seen = new Set<number>();
      const visited = new Set<number>([start]);
      const queue = [start];
      let endChamp: number | null = null;
      let endSlot: number | null = null;
      while (queue.length > 0 && endChamp === null) {
        const slot = queue.shift()!;
        for (const id of graph.candidates[slot]) {
          const champ = championIndex(graph, id);
          if (seen.has(champ) || next[slot] === champ) continue;
          seen.add(champ);
          parent.set(champ, slot);
          const holder = owner[champ];
          if (holder !== -1 && graph.slots[holder].team !== from) {
            endChamp = champ;
            endSlot = holder;
            break;
          }
          if (holder !== -1 && !visited.has(holder)) {
            visited.add(holder);
            queue.push(holder);
          }
        }
      }
      if (endChamp === null || endSlot === null) continue;
      let champ: number | null = endChamp;
      const flipped = new Set<number>();
      while (champ !== null && !flipped.has(champ)) {
        flipped.add(champ);
        const slot: number = parent.get(champ)!;
        const previous: number = next[slot];
        next[slot] = champ;
        champ = previous === -1 || slot === endSlot ? null : previous;
      }
      next[endSlot] = -1;
      moved = true;
    }
    if (!moved) break;
  }
  return next;
}

/** Champions and slots reachable by alternating paths from unmatched slots. */
function hallWitness(graph: Graph, assigned: number[]): HallWitness | null {
  const unmatched = assigned.map((champ, slot) => (champ === -1 ? slot : -1)).filter((slot) => slot !== -1);
  if (unmatched.length === 0) return null;
  const owner = owners(graph, assigned);
  const reachedSlots = new Set<number>(unmatched);
  const reachedChamps = new Set<number>();
  const queue = [...unmatched];
  while (queue.length > 0) {
    const slot = queue.shift()!;
    for (const id of graph.candidates[slot]) {
      const champ = championIndex(graph, id);
      if (reachedChamps.has(champ)) continue;
      reachedChamps.add(champ);
      const next = owner[champ];
      if (next !== -1 && !reachedSlots.has(next)) {
        reachedSlots.add(next);
        queue.push(next);
      }
    }
  }
  const slots = Array.from(reachedSlots).sort((a, b) => a - b).map((slot) => graph.slots[slot]);
  const teams = new Set(slots.map((slot) => slot.team));
  return {
    team: teams.size === 2 ? "both" : slots[0].team,
    slots,
    championIds: Array.from(reachedChamps).map((champ) => graph.champions[champ]).sort((a, b) => a.localeCompare(b)),
    shortage: slots.length - reachedChamps.size,
  };
}

function independent(pools: RolePools, games: number, unavailable: ReadonlySet<string>): number {
  const graph = buildGraph(
    [{ team: "c9", pools: livePools(pools, unavailable) }],
    Array.from({ length: games }, (_, index) => index + 1),
    [],
    unavailable,
  );
  return covered(graph, maximumMatching(graph));
}

function poolUnion(pools: Record<CompetitiveRole, string[]>): Set<string> {
  return new Set(COMPETITIVE_ROLES.flatMap((role) => pools[role]));
}

const TEAM_LABEL: Record<JointTeam, string> = { c9: "C9", opponent: "the opponent" };

export function analyzeJointFeasibility(input: JointFeasibilityInput): JointFeasibilityResult {
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const futureGameIndexes = [...input.futureGameIndexes];
  const opponentKnown = input.opponentPools !== null;
  const c9Live = livePools(input.c9Pools, unavailable);
  const opponentLive = input.opponentPools ? livePools(input.opponentPools, unavailable) : null;
  const teams: Array<{ team: JointTeam; pools: Record<CompetitiveRole, string[]> }> = [{ team: "c9", pools: c9Live }];
  if (opponentLive) teams.push({ team: "opponent", pools: opponentLive });

  const graph = buildGraph(teams, futureGameIndexes, input.reservedPicks, unavailable);
  const base = maximumMatching(graph);
  const maxCoveredSlots = covered(graph, base);
  const totalSlots = graph.slots.length;

  const c9Min = teamBound(graph, "c9", "min");
  const c9Max = teamBound(graph, "c9", "max");
  const opponentMin = opponentKnown ? maxCoveredSlots - c9Max : null;
  const opponentMax = opponentKnown ? maxCoveredSlots - c9Min : null;

  let example = base;
  if (opponentKnown && c9Min !== c9Max) {
    const even = Math.round(maxCoveredSlots / 2);
    const target = Math.min(c9Max, Math.max(c9Min, even));
    example = rebalance(graph, preferredMatching(graph, "c9"), "c9", target);
  }

  const assignments: JointAssignment[] = example.flatMap((champ, slot) =>
    champ === -1 ? [] : [{ ...graph.slots[slot], championId: graph.champions[champ] }],
  );

  const c9Pool = poolUnion(c9Live);
  const opponentPool = opponentLive ? poolUnion(opponentLive) : new Set<string>();
  const contestedChampionIds = Array.from(c9Pool).filter((id) => opponentPool.has(id)).sort((a, b) => a.localeCompare(b));

  const criticalChampionIds = Array.from(new Set([...c9Pool, ...opponentPool]))
    .sort((a, b) => a.localeCompare(b))
    .filter((championId) => {
      const reduced = new Set(unavailable);
      reduced.add(championId);
      const reducedTeams = teams.map((entry) => ({
        team: entry.team,
        pools: Object.fromEntries(
          COMPETITIVE_ROLES.map((role) => [role, entry.pools[role].filter((id) => id !== championId)]),
        ) as Record<CompetitiveRole, string[]>,
      }));
      const reducedGraph = buildGraph(reducedTeams, futureGameIndexes, input.reservedPicks, reduced);
      return covered(reducedGraph, maximumMatching(reducedGraph)) < maxCoveredSlots;
    });

  const witness = hallWitness(graph, example);
  const explanations: string[] = [];
  if (futureGameIndexes.length === 0) {
    explanations.push("No later games remain, so there are no future role slots to cover.");
  } else if (!opponentKnown) {
    explanations.push(
      `Opponent role pools are unavailable. C9 alone can cover ${covered(graph, example, "c9")}/${totalSlots} of its future slots. Joint coverage is unknown, not zero.`,
    );
  } else {
    const distinct = new Set([...c9Pool, ...opponentPool]).size;
    explanations.push(
      `Both teams need ${totalSlots} future role slots. At most ${maxCoveredSlots} can be filled at the same time, from ${distinct} distinct champions left in the two pools.`,
    );
    if (independent(input.c9Pools, futureGameIndexes.length, unavailable) === futureGameIndexes.length * 5
      && independent(input.opponentPools!, futureGameIndexes.length, unavailable) === futureGameIndexes.length * 5
      && maxCoveredSlots < totalSlots) {
      explanations.push("Each team can fill its own slots alone, but the two plans compete for the same champions.");
    }
  }
  if (witness) {
    const roles = Array.from(new Set(witness.slots.map((slot) => slot.role)));
    const who = witness.team === "both" ? "Both teams" : witness.team === "c9" ? "C9" : "The opponent";
    explanations.push(
      `${who}: ${witness.slots.length} future ${roles.join("/")} slot${witness.slots.length === 1 ? "" : "s"} can use only ${witness.championIds.length} champion${witness.championIds.length === 1 ? "" : "s"} (${witness.championIds.join(", ") || "none"}). At least ${witness.shortage} of those slots stay uncovered in every assignment.`,
    );
  }
  if (opponentKnown && c9Min !== c9Max) {
    explanations.push(
      `The shortage is shared: across maximum assignments C9 covers ${c9Min}–${c9Max} slots and ${TEAM_LABEL.opponent} covers ${opponentMin}–${opponentMax}. The example splits them as evenly as those limits allow. It is not a prediction of either team's strategy.`,
    );
  } else if (opponentKnown && witness && c9Min === c9Max) {
    explanations.push(`In every maximum assignment C9 covers exactly ${c9Min} slots, so this result does not depend on which assignment is chosen.`);
  }

  return {
    status: opponentKnown ? "complete" : "opponent-unknown",
    futureGameIndexes,
    totalSlots,
    maxCoveredSlots,
    uncoveredSlots: totalSlots - maxCoveredSlots,
    feasible: totalSlots > 0 && maxCoveredSlots === totalSlots,
    c9: { min: c9Min, max: c9Max, coveredInExample: covered(graph, example, "c9") },
    opponent: opponentKnown
      ? { min: opponentMin!, max: opponentMax!, coveredInExample: covered(graph, example, "opponent") }
      : null,
    c9Independent: independent(input.c9Pools, futureGameIndexes.length, unavailable),
    opponentIndependent: input.opponentPools ? independent(input.opponentPools, futureGameIndexes.length, unavailable) : null,
    assignments,
    contestedChampionIds,
    criticalChampionIds,
    witnesses: witness ? [witness] : [],
    explanations,
    objective: "Maximum joint coverage. The example assignment balances the two teams and is not a strategy prediction.",
  };
}
