/**
 * Brute-force restatement of the preparation decision, for tests only.
 * It imports no production matching, disruption, repair or readiness code:
 * only types and the independent stress verifier.
 */
import {
  referenceClassify,
  referencePlanFeasible,
  referenceStressEvaluate,
} from "@/lib/strategy/stress-reference.test-helper";
import type { Disruption } from "@/lib/strategy/stress";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { CompetitiveRole, SeriesState } from "@/lib/types";

const ROLES: readonly CompetitiveRole[] = ["top", "jungle", "mid", "bot", "support"];
type Answers = Readonly<Record<string, "ready" | "practice" | "unplayable">>;
type Pools = { c9: RolePools; opponent: RolePools | null };

export interface ReferenceEdit {
  gameIndex: number;
  out: string;
  into: string;
}

export interface ReferenceOption {
  kind: "keep" | "swap" | "practice" | "practice-swap";
  edit: ReferenceEdit | null;
  prepared: string[];
  fieldable: boolean;
  covered: number;
  breaking: number;
  void: number;
  introduced: number;
}

function allowedPools(pools: RolePools, answers: Answers, prepared: string[], committed: Set<string>): RolePools {
  const out = {} as Record<CompetitiveRole, string[]>;
  for (const role of ROLES) {
    out[role] = [];
    for (const id of pools[role]) {
      const key = `${id}:${role}`;
      const usable = committed.has(id)
        || answers[key] === undefined
        || answers[key] === "ready"
        || (answers[key] === "practice" && prepared.includes(key));
      if (usable) out[role].push(id);
    }
  }
  return out;
}

const parse = (key: string): Disruption[] =>
  key.split("|").map((part) => {
    const [game, kind, championId] = part.split(":");
    return { gameIndex: Number(game.slice(1)), kind: kind as "ban" | "pick", championId };
  });

function validResponses(state: SeriesState, pools: Pools): string[] {
  return [...referenceStressEvaluate(state, pools, 1).outcomesByKey]
    .filter(([, outcome]) => outcome !== "opponent-infeasible")
    .map(([key]) => key);
}

function withEdit(state: SeriesState, edit: ReferenceEdit): SeriesState {
  return {
    ...state,
    games: state.games.map((g) =>
      g.gameIndex === edit.gameIndex
        ? { ...g, plannedPicks: g.plannedPicks.map((id) => (id === edit.out ? edit.into : id)) }
        : g,
    ),
  };
}

export function referenceDecision(state: SeriesState, configured: Pools, answers: Answers) {
  const universe = validResponses(state, configured);
  if (universe.length === 0) return null;
  const target = state.games.find((g) => !(state.lockedGames ?? []).includes(g.gameIndex))?.gameIndex ?? 5;
  const earlier = state.games.filter((g) => g.gameIndex < target);
  const picked = new Set(state.games.flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]));
  const everyone = [...new Set(ROLES.flatMap((role) => configured.c9[role]))];

  const edits: (ReferenceEdit | null)[] = [null];
  for (const game of earlier) {
    const banned = [...game.priorityBans, ...(game.opponentBans ?? [])];
    for (const out of game.plannedPicks) {
      for (const into of everyone) {
        if (picked.has(into) || banned.includes(into)) continue;
        // Nor may it spend a champion that a later game already records as banned.
        if (state.games.some((g) => g.gameIndex > game.gameIndex && [...g.priorityBans, ...(g.opponentBans ?? [])].includes(into))) continue;
        const edit = { gameIndex: game.gameIndex, out, into };
        // A swap may not turn a fieldable plan into one the full pools cannot field.
        if (referencePlanFeasible(state, configured) && !referencePlanFeasible(withEdit(state, edit), configured)) continue;
        edits.push(edit);
      }
    }
  }

  const practice = ROLES.flatMap((role) => configured.c9[role].map((id) => `${id}:${role}`))
    .filter((key) => answers[key] === "practice")
    .slice(0, 8);
  const commitments: string[][] = [[]];
  for (let i = 0; i < practice.length; i += 1) {
    commitments.push([practice[i]]);
    for (let j = i + 1; j < practice.length; j += 1) commitments.push([practice[i], practice[j]]);
  }

  const options: ReferenceOption[] = [];
  for (const edit of edits) {
    const draft = edit ? withEdit(state, edit) : state;
    const fresh = edit ? validResponses(draft, configured).filter((key) => !universe.includes(key)) : [];
    const committed = new Set(earlier.flatMap((g) =>
      g.plannedPicks.filter((id) => draft.games.find((d) => d.gameIndex === g.gameIndex)!.plannedPicks.includes(id))));
    for (const prepared of commitments) {
      const pools = { c9: allowedPools(configured.c9, answers, prepared, committed), opponent: configured.opponent };
      const fieldable = referencePlanFeasible(draft, pools);
      let covered = 0;
      let breaking = 0;
      let gone = 0;
      for (const key of universe) {
        const outcome = referenceClassify(draft, parse(key), pools);
        if (outcome === "invalid-disruption" || outcome === "opponent-infeasible") gone += 1;
        else if (fieldable && outcome === "valid-survives") covered += 1;
        else breaking += 1;
      }
      const introduced = fresh.filter((key) => referenceClassify(draft, parse(key), pools) === "valid-breaks-c9").length;
      const kind = prepared.length ? (edit ? "practice-swap" : "practice") : edit ? "swap" : "keep";
      if (kind !== "keep" && !fieldable) continue;
      options.push({ kind, edit, prepared, fieldable, covered, breaking, void: gone, introduced });
    }
  }

  const keep = options.find((o) => o.kind === "keep")!;
  const risk = (o: ReferenceOption) => o.breaking + o.introduced;
  const better = options.filter(
    (o) => o.fieldable && (!keep.fieldable || (o.covered > keep.covered && risk(o) < risk(keep))),
  );
  better.sort((a, b) =>
    risk(a) - risk(b) || a.prepared.length - b.prepared.length || Number(a.edit !== null) - Number(b.edit !== null));
  return { universe, keep, better, best: better[0] ?? keep };
}
