/** Materials and scoring for the paper-versus-app coaching study, taken from the app's own exercises. */
import { championName, registerChampionNames, resolveChampionId } from "@/lib/data/champions";
import {
  bo5TradeoffRolePools,
  createBo5TradeoffPlan,
  createReserveResiliencePlan,
  reserveResilienceRolePools,
} from "@/lib/data/demo-plan";
import { withDerivedSpent } from "@/lib/fearless/locks";
import { assessComposition } from "@/lib/draft/composition";
import { COMPETITIVE_ROLES, type RolePools } from "@/lib/scenario/feasibility";
import { stressTestPlan } from "@/lib/strategy/stress";
import type { SeriesState } from "@/lib/types";

// The app gets these names from opponent data; the printed sheets and scorer need them without it.
registerChampionNames({
  ambessa: "Ambessa", cassiopeia: "Cassiopeia", jarvaniv: "Jarvan IV", kalista: "Kalista",
  lucian: "Lucian", milio: "Milio", sion: "Sion", syndra: "Syndra", tahmkench: "Tahm Kench",
  wukong: "Wukong", yone: "Yone",
});

export type ScenarioId = "A" | "B";
type Pools = { c9: RolePools; opponent: RolePools };

export function studyScenario(id: ScenarioId): { state: SeriesState; pools: Pools } {
  return id === "A"
    ? { state: createReserveResiliencePlan(), pools: reserveResilienceRolePools() }
    : { state: createBo5TradeoffPlan(), pools: bo5TradeoffRolePools() };
}

const earlierPicks = (state: SeriesState) =>
  state.games.filter((g) => g.gameIndex < 5).flatMap((g) => [...g.plannedPicks, ...g.opponentPicks]);

/** Champions whose single Game 5 ban leaves no legal five-role lineup. */
export function breakingBans(state: SeriesState, pools: Pools): string[] {
  return stressTestPlan(state, pools, 1, { suggestRepairs: false }).breakingSets
    .flatMap((set) => set.disruptions.filter((d) => d.kind === "ban").map((d) => d.championId))
    .sort();
}

const toId = (name: string) => resolveChampionId(name) ?? name.trim().toLowerCase();

export function checkLineup(id: ScenarioId, names: string[]): { legal: boolean; reason: string } {
  const { state, pools } = studyScenario(id);
  const picks = names.map(toId);
  if (new Set(picks).size !== 5) return { legal: false, reason: "A lineup needs five different champions." };
  const result = assessComposition({
    championIds: picks,
    pools: pools.c9,
    unavailableChampionIds: earlierPicks(state),
    bannedChampionIds: [],
    label: "Game 5",
  });
  return { legal: result.status === "feasible", reason: result.explanations.join(" ") || result.status };
}

/** Score one earlier-game C9 swap: how many single bans still break Game 5 afterwards. */
export function checkSwap(id: ScenarioId, gameIndex: number, outgoing: string, incoming: string) {
  const { state, pools } = studyScenario(id);
  const [from, to] = [toId(outgoing), toId(incoming)];
  const game = state.games.find((g) => g.gameIndex === gameIndex && gameIndex < 5);
  const inPool = COMPETITIVE_ROLES.some((role) => pools.c9[role].includes(to));
  const before = breakingBans(state, pools).length;
  if (!game?.plannedPicks.includes(from) || !inPool || earlierPicks(state).includes(to)) {
    return { legal: false, before, after: null };
  }
  const next = withDerivedSpent({
    ...state,
    games: state.games.map((g) =>
      g === game ? { ...g, plannedPicks: g.plannedPicks.map((c) => (c === from ? to : c)) } : g,
    ),
  });
  const result = stressTestPlan(next, pools, 1, { suggestRepairs: false });
  const legal = result.status !== "already-impossible";
  return { legal, before, after: legal ? result.breakingDisruptionCount : null };
}

const names = (ids: readonly string[]) => ids.map(championName).join(", ");

export function handout(id: ScenarioId): string {
  const { state, pools } = studyScenario(id);
  const poolLines = (pool: RolePools) => COMPETITIVE_ROLES.map((role) => `- ${role}: ${names(pool[role])}`).join("\n");
  return `# Drafting challenge ${id}

Participant code: ______    Start time: ______    End time: ______

This is a hypothetical exercise. The pools and picks are not real team data.

## Rules

- Best of five, Fearless: once either team picks a champion, nobody can pick it again in the series.
- Bans last for one game only.
- A lineup needs five different champions, one per role, all from your role pool.

## Games 1–4

| Game | Your picks | Opponent picks |
|---|---|---|
${state.games.filter((g) => g.gameIndex < 5).map((g) => `| ${g.gameIndex} | ${names(g.plannedPicks)} | ${names(g.opponentPicks)} |`).join("\n")}

## Your role pool

${poolLines(pools.c9)}

## Opponent role pool

${poolLines(pools.opponent)}

## Questions about Game 5

1. Which champions, if the opponent banned only that one, would leave you with no legal lineup?

2. Write one legal Game 5 lineup (top, jungle, mid, bot, support).

${id === "A" ? "3. Change exactly one of your picks in Games 1–4 so that fewer single bans can break Game 5. Write the game, the champion out and the champion in.\n\n" : ""}${id === "A" ? 4 : 3}. How confident are you in your answers? (1 = guessing, 5 = certain)
`;
}
