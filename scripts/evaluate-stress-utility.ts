import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { illustrativeC9RolePools } from "../src/lib/scenario/simulate";
import { createEmptySeries } from "../src/lib/fearless/engine";
import { isCloud9TeamName } from "../src/lib/grid/map";
import type { CorpusGame } from "../src/lib/grid/corpus";
import { evaluatePlanFeasibility, stressTestPlan } from "../src/lib/strategy/stress";

function loadGames(): CorpusGame[] {
  const file = path.join(process.cwd(), ".local-cache", "league-games.json");
  if (!existsSync(file)) throw new Error("Run npm run corpus:build first.");
  return JSON.parse(readFileSync(file, "utf8")) as CorpusGame[];
}

function c9Team(game: CorpusGame) {
  return game.teams.find((team) => isCloud9TeamName(team.teamName)) ?? null;
}

function opponentTeam(game: CorpusGame) {
  return game.teams.find((team) => !isCloud9TeamName(team.teamName)) ?? null;
}

/**
 * Retrospective coaching-utility check on authorized local games.
 * This is not a win-rate study and not an untouched predictive holdout.
 */
function main() {
  const games = loadGames();
  const pools = { c9: illustrativeC9RolePools(), opponent: null };
  const bySeries = new Map<string, CorpusGame[]>();
  for (const game of games) {
    if (!c9Team(game)) continue;
    const list = bySeries.get(game.seriesKey) ?? [];
    list.push(game);
    bySeries.set(game.seriesKey, list);
  }

  let seriesChecked = 0;
  let laterGames = 0;
  let actualPlanIllegalUnderTags = 0;
  let stressFlaggedBeforeLaterGame = 0;
  let observedDisruptionBrokePreparedPlan = 0;
  let repairRestored = 0;
  let abstained = 0;

  for (const seriesGames of bySeries.values()) {
    const ordered = [...seriesGames].sort((a, b) => a.gameIndex - b.gameIndex);
    if (ordered.length < 3) continue;
    seriesChecked += 1;
    for (let index = 2; index < ordered.length; index += 1) {
      laterGames += 1;
      const prior = ordered.slice(0, index);
      const current = ordered[index];
      const c9 = c9Team(current);
      const opponent = opponentTeam(current);
      if (!c9 || !opponent) {
        abstained += 1;
        continue;
      }
      let state = createEmptySeries({
        format: ordered.length > 3 ? "Bo5" : "Bo3",
        opponentId: "fly",
        patch: current.patch,
      });
      state = {
        ...state,
        games: state.games.map((game) => {
          const historical = prior.find((item) => item.gameIndex === game.gameIndex);
          if (!historical) {
            if (game.gameIndex === current.gameIndex) {
              return { ...game, plannedPicks: [...c9.picks] };
            }
            return game;
          }
          return {
            ...game,
            plannedPicks: [...(c9Team(historical)?.picks ?? [])],
            opponentPicks: [...(opponentTeam(historical)?.picks ?? [])],
            priorityBans: [...(c9Team(historical)?.bans ?? [])],
          };
        }),
        lockedGames: prior.map((item) => item.gameIndex as 1 | 2 | 3 | 4 | 5),
        activeGameIndex: current.gameIndex as 1 | 2 | 3 | 4 | 5,
      };

      const poolIds = new Set(Object.values(pools.c9).flat());
      if (c9.picks.some((championId) => !poolIds.has(championId))) {
        abstained += 1;
        actualPlanIllegalUnderTags += 1;
        continue;
      }

      const prepared = evaluatePlanFeasibility(state, pools);
      if (!prepared.feasible) actualPlanIllegalUnderTags += 1;

      const stress = stressTestPlan(state, pools, 1);
      if (stress.status === "breaks-after-tested-actions") stressFlaggedBeforeLaterGame += 1;

      const disrupted = {
        ...state,
        games: state.games.map((game) => game.gameIndex === current.gameIndex
          ? { ...game, priorityBans: [...opponent.bans], opponentPicks: [...opponent.picks] }
          : game),
      };
      const afterObserved = evaluatePlanFeasibility(disrupted, pools);
      if (prepared.feasible && !afterObserved.feasible) {
        observedDisruptionBrokePreparedPlan += 1;
        if (stress.repairs.some((repair) => repair.survivesSameDisruption || repair.changedSelections > 0)) {
          repairRestored += 1;
        }
      }
    }
  }

  const summary = {
    method: "retrospective-stress-utility-v1",
    note: "Uses illustrative role tags, not observed player pools. Counts are retrospective scenario checks, not match-win evidence.",
    seriesChecked,
    laterGames,
    actualPlanIllegalUnderTags,
    stressFlaggedBeforeLaterGame,
    observedDisruptionBrokePreparedPlan,
    repairCandidatesWhenObservedBreak: repairRestored,
    abstained,
  };
  const dir = path.join(process.cwd(), ".local-cache");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "stress-utility.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
}

main();
