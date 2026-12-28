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
   * Hard future reservations. A reserved champion may only fill a role it
   * already plays, and only for the reserved team and game. When a legal
   * placement exists, the champion must be assigned there.
   */
  reservedPicks?: ReadonlyArray<{ team: JointTeam; gameIndex: number; championId: string }>;
  /** Champions banned in a specific future game. Bans do not spend the champion. */
  gameBans?: ReadonlyArray<{ gameIndex: number; championId: string }>;
}

export interface ReservationIssue {
  kind:
    | "duplicate"
    | "cross-team"
    | "multi-game"
    | "spent"
    | "incompatible-pool"
    | "banned"
    | "outside-series"
    | "unassignable";
  championId: string;
  message: string;
}

export interface TerminalRoleCoverage {
  team: JointTeam;
  role: CompetitiveRole;
  /** Some legal matching can cover this slot. */
  coverable: boolean;
  /** Some maximum-coverage assignment covers this slot. */
  coverableInSomeMaximum: boolean;
  /** Every maximum-coverage assignment covers this slot. */
  coveredInEveryMaximum: boolean;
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
  reservationStatus: "none" | "satisfied" | "infeasible";
  reservationIssues: ReservationIssue[];
  terminalGame: {
    gameIndex: number;
    minCovered: number;
    maxCovered: number;
    roles: TerminalRoleCoverage[];
  } | null;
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

function poolHas(pools: RolePools | Record<CompetitiveRole, string[]>, championId: string): boolean {
  return COMPETITIVE_ROLES.some((role) => (pools[role] ?? []).includes(championId));
}

/** A reservation may restrict eligibility. It never adds a champion to a role pool. */
export function championEligibleForSlot(
  slot: JointSlot,
  championId: string,
  pools: Record<CompetitiveRole, string[]>,
  unavailable: ReadonlySet<string>,
  reserved: JointFeasibilityInput["reservedPicks"],
  gameBans: JointFeasibilityInput["gameBans"],
): boolean {
  if (!championId || unavailable.has(championId)) return false;
  if (!(pools[slot.role] ?? []).includes(championId)) return false;
  if ((gameBans ?? []).some((ban) => ban.gameIndex === slot.gameIndex && ban.championId === championId)) return false;
  for (const pick of reserved ?? []) {
    if (pick.championId !== championId) continue;
    if (pick.team !== slot.team || pick.gameIndex !== slot.gameIndex) return false;
  }
  return true;
}

function buildGraph(
  teams: Array<{ team: JointTeam; pools: Record<CompetitiveRole, string[]> }>,
  futureGameIndexes: readonly number[],
  reserved: JointFeasibilityInput["reservedPicks"],
  unavailable: ReadonlySet<string>,
  gameBans: JointFeasibilityInput["gameBans"] = [],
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
    const list = (team.pools[slot.role] ?? [])
      .filter((championId) => championEligibleForSlot(slot, championId, team.pools, unavailable, reserved, gameBans))
      .sort((a, b) => a.localeCompare(b));
    for (const id of list) if (!champions.includes(id)) champions.push(id);
    return list;
  });
  return { slots, candidates, champions };
}

function championIndex(graph: Graph, championId: string): number {
  return graph.champions.indexOf(championId);
}

function syncOwners(graph: Graph, assigned: number[]): number[] {
  const owner = new Array<number>(graph.champions.length).fill(-1);
  assigned.forEach((champ, slot) => {
    if (champ !== -1) owner[champ] = slot;
  });
  return owner;
}

/** Maximum matching. Required champions must stay matched. Returns null when a hard reservation cannot be placed. */
function maximumMatching(graph: Graph, requiredChampionIds: readonly string[] = []): number[] | null {
  const assigned = new Array<number>(graph.slots.length).fill(-1);

  function augmentSlot(slot: number, seen: boolean[], owner: number[]): boolean {
    for (const id of graph.candidates[slot]) {
      const champ = championIndex(graph, id);
      if (champ < 0 || seen[champ]) continue;
      seen[champ] = true;
      if (owner[champ] === -1 || augmentSlot(owner[champ], seen, owner)) {
        owner[champ] = slot;
        assigned[slot] = champ;
        return true;
      }
    }
    return false;
  }

  function placeChampion(champ: number, seenSlots: boolean[], owner: number[]): boolean {
    for (let slot = 0; slot < graph.slots.length; slot += 1) {
      if (seenSlots[slot] || !graph.candidates[slot].includes(graph.champions[champ])) continue;
      seenSlots[slot] = true;
      const occupant = assigned[slot];
      if (occupant === -1 || placeChampion(occupant, seenSlots, owner)) {
        if (occupant !== -1) owner[occupant] = -1;
        assigned[slot] = champ;
        owner[champ] = slot;
        return true;
      }
    }
    return false;
  }

  let owner = syncOwners(graph, assigned);
  for (const championId of requiredChampionIds) {
    const champ = championIndex(graph, championId);
    if (champ < 0) return null;
    if (owner[champ] === -1 && !placeChampion(champ, new Array<boolean>(graph.slots.length).fill(false), owner)) return null;
    owner = syncOwners(graph, assigned);
  }

  for (let slot = 0; slot < graph.slots.length; slot += 1) {
    if (assigned[slot] === -1) augmentSlot(slot, new Array<boolean>(graph.champions.length).fill(false), owner);
    owner = syncOwners(graph, assigned);
  }
  if (requiredChampionIds.some((championId) => {
    const champ = championIndex(graph, championId);
    return champ < 0 || owner[champ] === -1;
  })) return null;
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
  lower: number;
  initial: number;
}

function addEdge(nodes: FlowEdge[][], from: number, to: number, cap: number, cost: number, lower = 0) {
  nodes[from].push({ to, cap, cost, rev: nodes[to].length, lower, initial: cap });
  nodes[to].push({ to: from, cap: 0, cost: -cost, rev: nodes[from].length - 1, lower: 0, initial: 0 });
}

function edmondsKarp(nodes: FlowEdge[][], source: number, sink: number, nodeLimit: number): number {
  let flow = 0;
  for (;;) {
    const prevNode = new Array<number>(nodeLimit).fill(-1);
    const prevEdge = new Array<number>(nodeLimit).fill(-1);
    const queue = [source];
    prevNode[source] = source;
    while (queue.length > 0 && prevNode[sink] === -1) {
      const node = queue.shift()!;
      nodes[node].forEach((edge, index) => {
        if (edge.cap <= 0 || edge.to >= nodeLimit || prevNode[edge.to] !== -1) return;
        prevNode[edge.to] = node;
        prevEdge[edge.to] = index;
        queue.push(edge.to);
      });
    }
    if (prevNode[sink] === -1) break;
    let add = Infinity;
    for (let node = sink; node !== source; node = prevNode[node]) {
      add = Math.min(add, nodes[prevNode[node]][prevEdge[node]].cap);
    }
    for (let node = sink; node !== source; node = prevNode[node]) {
      const edge = nodes[prevNode[node]][prevEdge[node]];
      edge.cap -= add;
      nodes[node][edge.rev].cap += add;
    }
    flow += add;
  }
  return flow;
}

function shortestPath(nodes: FlowEdge[][], source: number, sink: number, nodeLimit: number): { prevNode: number[]; prevEdge: number[] } | null {
  const dist = new Array<number>(nodeLimit).fill(Infinity);
  const prevNode = new Array<number>(nodeLimit).fill(-1);
  const prevEdge = new Array<number>(nodeLimit).fill(-1);
  dist[source] = 0;
  const queue = [source];
  const queued = new Set<number>([source]);
  while (queue.length > 0) {
    const node = queue.shift()!;
    queued.delete(node);
    nodes[node].forEach((edge, index) => {
      if (edge.cap <= 0 || edge.to >= nodeLimit || dist[node] + edge.cost >= dist[edge.to]) return;
      dist[edge.to] = dist[node] + edge.cost;
      prevNode[edge.to] = node;
      prevEdge[edge.to] = index;
      if (!queued.has(edge.to)) {
        queue.push(edge.to);
        queued.add(edge.to);
      }
    });
  }
  return Number.isFinite(dist[sink]) ? { prevNode, prevEdge } : null;
}

function cancelNegativeCycles(nodes: FlowEdge[][], nodeLimit: number): void {
  for (let guard = 0; guard < nodeLimit * nodeLimit; guard += 1) {
    const dist = new Array<number>(nodeLimit).fill(0);
    const prevNode = new Array<number>(nodeLimit).fill(-1);
    const prevEdge = new Array<number>(nodeLimit).fill(-1);
    let updated = -1;
    for (let pass = 0; pass < nodeLimit; pass += 1) {
      updated = -1;
      for (let node = 0; node < nodeLimit; node += 1) {
        nodes[node].forEach((edge, index) => {
          if (edge.cap <= 0 || edge.to >= nodeLimit) return;
          if (dist[node] + edge.cost < dist[edge.to]) {
            dist[edge.to] = dist[node] + edge.cost;
            prevNode[edge.to] = node;
            prevEdge[edge.to] = index;
            updated = edge.to;
          }
        });
      }
      if (updated === -1) return;
    }
    let cycleNode = updated;
    for (let step = 0; step < nodeLimit; step += 1) cycleNode = prevNode[cycleNode];
    let cursor = cycleNode;
    do {
      const edge = nodes[prevNode[cursor]][prevEdge[cursor]];
      edge.cap -= 1;
      nodes[cursor][edge.rev].cap += 1;
      cursor = prevNode[cursor];
    } while (cursor !== cycleNode);
  }
}

/**
 * Maximum matching of minimum slot cost. Required champions are lower-bounded,
 * so a hard reservation cannot be dropped to improve the objective.
 */
function minCostMatching(
  graph: Graph,
  slotCost: (slot: JointSlot) => number,
  requiredChampionIds: readonly string[] = [],
): number[] | null {
  const slotCount = graph.slots.length;
  const champCount = graph.champions.length;
  const source = 0;
  const sink = 1 + slotCount + champCount;
  const nodes: FlowEdge[][] = Array.from({ length: sink + 1 }, () => []);
  const required = new Set(requiredChampionIds);

  for (const championId of requiredChampionIds) {
    if (championIndex(graph, championId) < 0) return null;
  }

  for (let slot = 0; slot < slotCount; slot += 1) {
    addEdge(nodes, source, 1 + slot, 1, slotCost(graph.slots[slot]));
    for (const id of graph.candidates[slot]) {
      addEdge(nodes, 1 + slot, 1 + slotCount + championIndex(graph, id), 1, 0);
    }
  }
  for (let champ = 0; champ < champCount; champ += 1) {
    addEdge(nodes, 1 + slotCount + champ, sink, 1, 0, required.has(graph.champions[champ]) ? 1 : 0);
  }

  const balance = new Array<number>(nodes.length).fill(0);
  for (let from = 0; from < sink + 1; from += 1) {
    for (const edge of nodes[from]) {
      if (edge.lower <= 0) continue;
      edge.cap -= edge.lower;
      balance[edge.to] += edge.lower;
      balance[from] -= edge.lower;
    }
  }

  const originalCount = sink + 1;
  const superSource = nodes.length;
  const superSink = nodes.length + 1;
  nodes.push([], []);
  let demand = 0;
  for (let node = 0; node < originalCount; node += 1) {
    if (balance[node] > 0) {
      addEdge(nodes, superSource, node, balance[node], 0);
      demand += balance[node];
    } else if (balance[node] < 0) {
      addEdge(nodes, node, superSink, -balance[node], 0);
    }
  }
  addEdge(nodes, sink, source, slotCount + champCount + 1, 0);
  if (edmondsKarp(nodes, superSource, superSink, nodes.length) !== demand) return null;
  for (const edge of nodes[sink]) {
    if (edge.to === source) edge.cap = 0;
  }
  for (const edge of nodes[source]) {
    if (edge.to === sink) edge.cap = 0;
  }

  while (shortestPath(nodes, source, sink, originalCount)) {
    const path = shortestPath(nodes, source, sink, originalCount);
    if (!path) break;
    for (let node = sink; node !== source; node = path.prevNode[node]) {
      const edge = nodes[path.prevNode[node]][path.prevEdge[node]];
      edge.cap -= 1;
      nodes[node][edge.rev].cap += 1;
    }
  }
  cancelNegativeCycles(nodes, originalCount);

  const assigned = new Array<number>(slotCount).fill(-1);
  for (let slot = 0; slot < slotCount; slot += 1) {
    for (const edge of nodes[1 + slot]) {
      const champNode = edge.to - 1 - slotCount;
      if (champNode < 0 || champNode >= champCount) continue;
      if (edge.initial - edge.cap > 0) assigned[slot] = champNode;
    }
  }
  if (requiredChampionIds.some((championId) => !assigned.includes(championIndex(graph, championId)))) return null;
  return assigned;
}

function preferredMatching(graph: Graph, team: JointTeam, requiredChampionIds: readonly string[] = []): number[] {
  const matched = minCostMatching(graph, (slot) => (slot.team === team ? 0 : 1), requiredChampionIds);
  if (matched) return matched;
  return maximumMatching(graph, requiredChampionIds) ?? maximumMatching(graph) ?? new Array<number>(graph.slots.length).fill(-1);
}

function teamBound(graph: Graph, team: JointTeam, direction: "min" | "max", requiredChampionIds: readonly string[] = []): number {
  if (direction === "max") return covered(graph, preferredMatching(graph, team, requiredChampionIds), team);
  const other: JointTeam = team === "c9" ? "opponent" : "c9";
  return covered(graph, preferredMatching(graph, other, requiredChampionIds), team);
}

/** Move coverage from one team to the other without reducing the matching size. */
function rebalance(graph: Graph, assigned: number[], from: JointTeam, targetFrom: number, requiredChampionIds: readonly string[]): number[] {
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
      const beforeMove = [...next];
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
      const ownerAfter = syncOwners(graph, next);
      const kept = requiredChampionIds.every((championId) => {
        const index = championIndex(graph, championId);
        return index >= 0 && ownerAfter[index] !== -1;
      });
      if (!kept) {
        next.splice(0, next.length, ...beforeMove);
        continue;
      }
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

function independent(
  pools: RolePools,
  futureGameIndexes: readonly number[],
  unavailable: ReadonlySet<string>,
  reserved: JointFeasibilityInput["reservedPicks"],
  gameBans: JointFeasibilityInput["gameBans"],
  team: JointTeam,
  requiredChampionIds: readonly string[],
): number {
  const graph = buildGraph(
    [{ team, pools: livePools(pools, unavailable) }],
    futureGameIndexes,
    reserved?.filter((pick) => pick.team === team),
    unavailable,
    gameBans,
  );
  const matched = maximumMatching(graph, requiredChampionIds) ?? maximumMatching(graph) ?? [];
  return covered(graph, matched);
}

function poolUnion(pools: Record<CompetitiveRole, string[]>): Set<string> {
  return new Set(COMPETITIVE_ROLES.flatMap((role) => pools[role] ?? []));
}

const TEAM_LABEL: Record<JointTeam, string> = { c9: "C9", opponent: "the opponent" };

function inspectReservations(
  input: JointFeasibilityInput,
  unavailable: ReadonlySet<string>,
): ReservationIssue[] {
  const issues: ReservationIssue[] = [];
  const picks = input.reservedPicks ?? [];
  const seen = new Map<string, number>();
  for (const pick of picks) {
    const key = `${pick.team}:${pick.gameIndex}:${pick.championId}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    if (!input.futureGameIndexes.includes(pick.gameIndex)) {
      issues.push({
        kind: "outside-series",
        championId: pick.championId,
        message: `${pick.championId} is reserved for game ${pick.gameIndex}, which is not a remaining game.`,
      });
    }
    if (unavailable.has(pick.championId)) {
      issues.push({
        kind: "spent",
        championId: pick.championId,
        message: `${pick.championId} is reserved but already spent.`,
      });
    }
    if ((input.gameBans ?? []).some((ban) => ban.gameIndex === pick.gameIndex && ban.championId === pick.championId)) {
      issues.push({
        kind: "banned",
        championId: pick.championId,
        message: `${pick.championId} is reserved for game ${pick.gameIndex} and banned in that game.`,
      });
    }
    const pools = pick.team === "c9" ? input.c9Pools : input.opponentPools;
    if (!pools) {
      issues.push({
        kind: "incompatible-pool",
        championId: pick.championId,
        message: `${pick.championId} is reserved for the opponent, but opponent role pools are unavailable.`,
      });
    } else if (!poolHas(pools, pick.championId)) {
      issues.push({
        kind: "incompatible-pool",
        championId: pick.championId,
        message: `${pick.championId} is reserved for ${pick.team} but is outside that team's configured role pool. This is a pool-model limitation, not an invented role.`,
      });
    }
  }
  for (const [key, count] of seen) {
    if (count > 1) {
      issues.push({ kind: "duplicate", championId: key.split(":")[2] ?? key, message: `Reservation ${key} is duplicated.` });
    }
  }
  const byChampion = new Map<string, typeof picks>();
  for (const pick of picks) byChampion.set(pick.championId, [...(byChampion.get(pick.championId) ?? []), pick]);
  for (const [championId, group] of byChampion) {
    if (new Set(group.map((pick) => pick.team)).size > 1) {
      issues.push({ kind: "cross-team", championId, message: `${championId} is reserved by both teams.` });
    }
    if (new Set(group.map((pick) => pick.gameIndex)).size > 1) {
      issues.push({ kind: "multi-game", championId, message: `${championId} is reserved for more than one game.` });
    }
  }
  return issues;
}

function requiredFrom(input: JointFeasibilityInput, issues: readonly ReservationIssue[]): string[] {
  if ((input.reservedPicks ?? []).length === 0) return [];
  if (issues.length > 0) return [];
  return Array.from(new Set((input.reservedPicks ?? []).map((pick) => pick.championId)));
}

export function assignmentViolations(
  input: JointFeasibilityInput,
  assignments: readonly JointAssignment[],
  enforceReservations = true,
): string[] {
  const violations: string[] = [];
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const used = new Set<string>();
  const slots = new Set<string>();
  for (const row of assignments) {
    const pools = row.team === "c9" ? input.c9Pools : input.opponentPools;
    if (!pools) {
      violations.push("opponent assignment returned while opponent pools are unknown");
      continue;
    }
    const live = livePools(pools, unavailable);
    if (!input.futureGameIndexes.includes(row.gameIndex)) {
      violations.push(`${row.championId} is assigned to game ${row.gameIndex}, which is not a remaining game`);
    }
    if (!championEligibleForSlot(row, row.championId, live, unavailable, input.reservedPicks, input.gameBans)) {
      violations.push(`${row.championId} is not eligible for ${row.team} game ${row.gameIndex} ${row.role}`);
    }
    if (used.has(row.championId)) violations.push(`${row.championId} is assigned more than once`);
    used.add(row.championId);
    const slotKey = `${row.team}:${row.gameIndex}:${row.role}`;
    if (slots.has(slotKey)) violations.push(`${slotKey} is assigned more than once`);
    slots.add(slotKey);
  }
  if (enforceReservations) {
    for (const pick of input.reservedPicks ?? []) {
      const placed = assignments.find((row) => row.championId === pick.championId);
      if (!placed || placed.team !== pick.team || placed.gameIndex !== pick.gameIndex) {
        violations.push(`${pick.championId} is reserved for ${pick.team} game ${pick.gameIndex} but is not assigned there`);
      }
    }
  }
  return violations;
}

function slotCoverable(graph: Graph, slotIndex: number, required: readonly string[], target: number, mustReachTarget: boolean): boolean {
  for (const championId of graph.candidates[slotIndex]) {
    const reduced: Graph = {
      slots: graph.slots,
      champions: graph.champions,
      candidates: graph.candidates.map((list, index) => {
        if (index === slotIndex) return [];
        return list.filter((id) => id !== championId);
      }),
    };
    const restRequired = required.filter((id) => id !== championId);
    const matched = maximumMatching(reduced, restRequired);
    if (!matched) continue;
    const size = covered(reduced, matched) + 1;
    if (!mustReachTarget || size >= target) return true;
  }
  return false;
}

function terminalCoverage(
  graph: Graph,
  required: readonly string[],
  maxCoveredSlots: number,
): JointFeasibilityResult["terminalGame"] {
  const gameIndex = graph.slots.at(-1)?.gameIndex;
  if (gameIndex === undefined) return null;
  const lastCost = (slot: JointSlot) => (slot.gameIndex === gameIndex ? 1 : 0);
  const minMatch = minCostMatching(graph, lastCost, required);
  const maxMatch = minCostMatching(graph, (slot) => (slot.gameIndex === gameIndex ? -1 : 0), required);
  const coveredLast = (assigned: number[] | null) =>
    assigned ? assigned.filter((champ, slot) => champ !== -1 && graph.slots[slot].gameIndex === gameIndex).length : 0;
  const roles: TerminalRoleCoverage[] = graph.slots.flatMap((slot, slotIndex) => {
    if (slot.gameIndex !== gameIndex) return [];
    const without: Graph = {
      ...graph,
      candidates: graph.candidates.map((list, index) => (index === slotIndex ? [] : list)),
    };
    const reduced = maximumMatching(without, required.filter((championId) => {
      if (!graph.candidates[slotIndex].includes(championId)) return true;
      return without.candidates.some((list) => list.includes(championId));
    }));
    const reducedCovered = reduced ? covered(without, reduced) : -1;
    return [{
      team: slot.team,
      role: slot.role,
      coverable: slotCoverable(graph, slotIndex, required, maxCoveredSlots, false),
      coverableInSomeMaximum: slotCoverable(graph, slotIndex, required, maxCoveredSlots, true),
      coveredInEveryMaximum: reducedCovered >= 0 && reducedCovered < maxCoveredSlots,
    }];
  });
  return {
    gameIndex,
    minCovered: coveredLast(minMatch),
    maxCovered: coveredLast(maxMatch),
    roles,
  };
}

function assignmentsOf(graph: Graph, example: number[]): JointAssignment[] {
  return example.flatMap((champ, slot) =>
    champ === -1 ? [] : [{ ...graph.slots[slot], championId: graph.champions[champ] }],
  );
}

function constrainedCoverage(
  graph: Graph,
  required: readonly string[],
): { matching: number[]; covered: number; reservationsPlaced: boolean } {
  const constrained = required.length > 0 ? maximumMatching(graph, required) : maximumMatching(graph);
  if (constrained) return { matching: constrained, covered: covered(graph, constrained), reservationsPlaced: true };
  const fallback = maximumMatching(graph) ?? new Array<number>(graph.slots.length).fill(-1);
  return { matching: fallback, covered: covered(graph, fallback), reservationsPlaced: required.length === 0 };
}

export function analyzeJointFeasibility(input: JointFeasibilityInput): JointFeasibilityResult {
  const unavailable = new Set(input.unavailableChampionIds ?? []);
  const futureGameIndexes = [...input.futureGameIndexes];
  const opponentKnown = input.opponentPools !== null;
  const c9Live = livePools(input.c9Pools, unavailable);
  const opponentLive = input.opponentPools ? livePools(input.opponentPools, unavailable) : null;
  const teams: Array<{ team: JointTeam; pools: Record<CompetitiveRole, string[]> }> = [{ team: "c9", pools: c9Live }];
  if (opponentLive) teams.push({ team: "opponent", pools: opponentLive });

  const reservationIssues = inspectReservations(input, unavailable);
  const graph = buildGraph(teams, futureGameIndexes, input.reservedPicks, unavailable, input.gameBans);
  let required = requiredFrom(input, reservationIssues);
  let placement = constrainedCoverage(graph, required);
  if (required.length > 0 && !placement.reservationsPlaced) {
    reservationIssues.push({
      kind: "unassignable",
      championId: required[0] ?? "",
      message: "The reserved champions cannot all be assigned to compatible roles in their reserved games.",
    });
    required = [];
    placement = constrainedCoverage(graph, []);
  }

  const reservationStatus = (input.reservedPicks ?? []).length === 0
    ? "none"
    : reservationIssues.length === 0 && placement.reservationsPlaced
      ? "satisfied"
      : "infeasible";
  const activeRequired = reservationStatus === "satisfied" ? requiredFrom(input, []) : [];
  const base = reservationStatus === "satisfied"
    ? (maximumMatching(graph, activeRequired) ?? placement.matching)
    : placement.matching;
  const maxCoveredSlots = covered(graph, base);
  const totalSlots = graph.slots.length;

  const c9Min = teamBound(graph, "c9", "min", activeRequired);
  const c9Max = teamBound(graph, "c9", "max", activeRequired);
  const opponentMin = opponentKnown ? maxCoveredSlots - c9Max : null;
  const opponentMax = opponentKnown ? maxCoveredSlots - c9Min : null;

  let example = base;
  if (opponentKnown && c9Min !== c9Max) {
    const even = Math.round(maxCoveredSlots / 2);
    const target = Math.min(c9Max, Math.max(c9Min, even));
    example = rebalance(graph, preferredMatching(graph, "c9", activeRequired), "c9", target, activeRequired);
  } else if (activeRequired.length > 0) {
    example = preferredMatching(graph, "c9", activeRequired);
    if (covered(graph, example) !== maxCoveredSlots) example = base;
  }

  let assignments = assignmentsOf(graph, example);
  if (assignmentViolations(input, assignments, reservationStatus === "satisfied").length > 0) {
    example = base;
    assignments = assignmentsOf(graph, example);
  }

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
      const reducedGraph = buildGraph(reducedTeams, futureGameIndexes, input.reservedPicks, reduced, input.gameBans);
      const reducedRequired = activeRequired.filter((id) => id !== championId);
      const reducedMatch = maximumMatching(reducedGraph, reducedRequired);
      if (!reducedMatch) return true;
      return covered(reducedGraph, reducedMatch) < maxCoveredSlots;
    });

  const witness = hallWitness(graph, example);
  const explanations: string[] = [];
  const c9Required = activeRequired.filter((id) => (input.reservedPicks ?? []).some((pick) => pick.team === "c9" && pick.championId === id));
  const opponentRequired = activeRequired.filter((id) => (input.reservedPicks ?? []).some((pick) => pick.team === "opponent" && pick.championId === id));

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
    if (
      independent(input.c9Pools, futureGameIndexes, unavailable, [], input.gameBans, "c9", []) === futureGameIndexes.length * 5
      && independent(input.opponentPools!, futureGameIndexes, unavailable, [], input.gameBans, "opponent", []) === futureGameIndexes.length * 5
      && maxCoveredSlots < totalSlots
    ) {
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
  for (const issue of reservationIssues) explanations.push(issue.message);

  const terminalGame = terminalCoverage(graph, activeRequired, maxCoveredSlots);
  if (terminalGame) {
    const lost = terminalGame.roles.filter((role) => !role.coverableInSomeMaximum);
    if (lost.length > 0) {
      explanations.push(
        `Game ${terminalGame.gameIndex}: ${lost.map((role) => `${role.team} ${role.role}`).join(", ")} cannot be covered in any maximum assignment under the current constraints.`,
      );
    }
  }

  return {
    status: opponentKnown ? "complete" : "opponent-unknown",
    futureGameIndexes,
    totalSlots,
    maxCoveredSlots,
    uncoveredSlots: totalSlots - maxCoveredSlots,
    feasible: totalSlots > 0 && maxCoveredSlots === totalSlots && reservationStatus !== "infeasible",
    c9: { min: c9Min, max: c9Max, coveredInExample: covered(graph, example, "c9") },
    opponent: opponentKnown
      ? { min: opponentMin!, max: opponentMax!, coveredInExample: covered(graph, example, "opponent") }
      : null,
    c9Independent: independent(input.c9Pools, futureGameIndexes, unavailable, input.reservedPicks, input.gameBans, "c9", c9Required),
    opponentIndependent: input.opponentPools
      ? independent(input.opponentPools, futureGameIndexes, unavailable, input.reservedPicks, input.gameBans, "opponent", opponentRequired)
      : null,
    assignments,
    contestedChampionIds,
    criticalChampionIds,
    witnesses: witness ? [witness] : [],
    explanations,
    objective: "Maximum joint coverage. Hard reservations are assigned when they are legal. The example assignment balances the two teams and is not a strategy prediction.",
    reservationStatus,
    reservationIssues,
    terminalGame,
  };
}
