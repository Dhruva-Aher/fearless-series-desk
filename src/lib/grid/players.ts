import { CHAMPIONS, championIdFromName, registerChampionName } from "@/lib/data/champions";
import type { CompetitiveRole, HistoricalDraft } from "@/lib/types";
import {
  mapSeriesStateToDrafts,
  opponentIdFromTeamName,
  type GridDraftAction,
  type GridGame,
  type GridPlayer,
  type GridSeriesState,
  type GridUnitKill,
} from "./map";

export interface GridRosterEntry {
  title?: string;
  series_id?: string;
  game_id?: string;
  game_number?: string;
  team_id?: string;
  team_name?: string;
  side?: string;
  player_id?: string;
  player_name?: string;
  character_id?: string;
  character_name?: string;
  participation_status?: string;
  session?: string;
}

export type PlayerRoleSource = "box-score" | "champion-inferred" | "unknown";
export type PlayerTeam = "c9" | "opponent";

export interface PlayerRoleEvidence {
  playerId: string;
  championId: string;
  laneMinions: number | null;
  neutralMonsters: number | null;
  visionScore: number | null;
}

export interface PlayerRoleClassification {
  role: CompetitiveRole | null;
  roleSource: PlayerRoleSource;
}

export interface GridPlayerGameRecord {
  seriesId: string;
  opponentId: string;
  team: PlayerTeam;
  playerId: string;
  playerName: string;
  gameIndex: 1 | 2 | 3 | 4 | 5;
  patch: string;
  date: string;
  gameTimestamp: string;
  championId: string;
  laneMinions: number | null;
  neutralMonsters: number | null;
  visionScore: number | null;
  role: CompetitiveRole | null;
  roleSource: PlayerRoleSource;
  spentEntering: string[];
  unavailableBeforePick: string[];
}

const LANE_ROLES: readonly CompetitiveRole[] = ["top", "mid", "bot"];
const MIN_JUNGLE_NEUTRAL_KILLS = 3;
const MIN_JUNGLE_GAP = 2;
const MIN_SUPPORT_MINION_GAP = 25;
const MIN_SUPPORT_MINION_GAP_RATE = 0.1;
const MIN_SUPPORT_VISION_GAP = 2;
const MIN_SUPPORT_VISION_GAP_RATE = 0.05;
const MIN_LANE_ROLE_MATCHES = 2;

function finiteCount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function unitCount(units: GridUnitKill[] | undefined, unitName: string): number | null {
  if (!units) return null;
  const matching = units.filter((unit) => unit.unitName?.toLowerCase() === unitName);
  if (matching.length === 0) return null;
  return matching.reduce((total, unit) => total + (finiteCount(unit.count) ?? 0), 0);
}

function averageRoleRoles(championId: string): CompetitiveRole[] {
  return CHAMPIONS.find((champion) => champion.id === championId)?.roles ?? [];
}

function permutations<T>(values: readonly T[]): T[][] {
  if (values.length < 2) return [Array.from(values)];
  return values.flatMap((value, index) =>
    permutations(values.filter((_, currentIndex) => currentIndex !== index)).map(
      (rest) => [value, ...rest],
    ),
  );
}

function classifyLaneRoles(
  rows: PlayerRoleEvidence[],
  output: Map<string, PlayerRoleClassification>,
): void {
  const possibilities = permutations(LANE_ROLES).map((assignment) => ({
    assignment,
    score: rows.reduce(
      (score, row, index) =>
        score + (averageRoleRoles(row.championId).includes(assignment[index]) ? 1 : 0),
      0,
    ),
  }));
  const bestScore = Math.max(...possibilities.map((possibility) => possibility.score));
  if (bestScore < MIN_LANE_ROLE_MATCHES) return;
  const best = possibilities.filter((possibility) => possibility.score === bestScore);

  rows.forEach((row, index) => {
    const assignedRoles = new Set(best.map((possibility) => possibility.assignment[index]));
    if (assignedRoles.size === 1) {
      output.set(row.playerId, {
        role: best[0].assignment[index],
        roleSource: "champion-inferred",
      });
    }
  });
}

/**
 * Derive conservative role hints from full-game stats and curated champion
 * roles. The result is a role hypothesis, not a GRID-provided position label.
 */
export function classifyRoles(
  teamRows: PlayerRoleEvidence[],
): Map<string, PlayerRoleClassification> {
  const result = new Map<string, PlayerRoleClassification>(
    teamRows.map((row) => [row.playerId, { role: null, roleSource: "unknown" }]),
  );
  if (teamRows.length !== 5) return result;

  const neutralRanks = teamRows
    .filter((row) => row.neutralMonsters !== null)
    .sort((a, b) => (b.neutralMonsters ?? 0) - (a.neutralMonsters ?? 0));
  const jungleCandidate = neutralRanks[0];
  const jungleRunnerUp = neutralRanks[1];
  const neutralGap =
    (jungleCandidate?.neutralMonsters ?? 0) - (jungleRunnerUp?.neutralMonsters ?? 0);
  const jungleFound = Boolean(
    jungleCandidate &&
      (jungleCandidate.neutralMonsters ?? 0) >= MIN_JUNGLE_NEUTRAL_KILLS &&
      neutralGap >= MIN_JUNGLE_GAP,
  );

  if (!jungleFound || !jungleCandidate) return result;
  result.set(jungleCandidate.playerId, { role: "jungle", roleSource: "box-score" });

  const nonJungle = teamRows.filter((row) => row.playerId !== jungleCandidate.playerId);
  const minionRanks = nonJungle
    .filter((row) => row.laneMinions !== null)
    .sort((a, b) => (a.laneMinions ?? 0) - (b.laneMinions ?? 0));
  const visionRanks = nonJungle
    .filter((row) => row.visionScore !== null)
    .sort((a, b) => (b.visionScore ?? 0) - (a.visionScore ?? 0));
  const supportCandidate = minionRanks[0];
  const secondLowestMinions = minionRanks[1]?.laneMinions;
  const highestVision = visionRanks[0];
  const secondHighestVision = visionRanks[1]?.visionScore;
  const minionGap = (secondLowestMinions ?? 0) - (supportCandidate?.laneMinions ?? 0);
  const visionGap = (highestVision?.visionScore ?? 0) - (secondHighestVision ?? 0);
  const supportFound = Boolean(
    supportCandidate &&
      highestVision?.playerId === supportCandidate.playerId &&
      minionGap >= Math.max(MIN_SUPPORT_MINION_GAP, (secondLowestMinions ?? 0) * MIN_SUPPORT_MINION_GAP_RATE) &&
      visionGap >= Math.max(MIN_SUPPORT_VISION_GAP, (secondHighestVision ?? 0) * MIN_SUPPORT_VISION_GAP_RATE),
  );

  if (!supportFound || !supportCandidate) return result;
  result.set(supportCandidate.playerId, { role: "support", roleSource: "box-score" });

  const lanes = teamRows.filter(
    (row) => row.playerId !== jungleCandidate.playerId && row.playerId !== supportCandidate.playerId,
  );
  if (lanes.length === LANE_ROLES.length) classifyLaneRoles(lanes, result);
  return result;
}

function patchFromGame(game: GridGame): string {
  const version = game.titleVersion?.name ?? "";
  return version.match(/(\d+\.\d+)/)?.[1] ?? "unknown";
}

function actionChampionId(action: GridDraftAction): string {
  return championIdFromName(action.draftable?.name ?? action.draftable?.id ?? "");
}

function actionOrder(action: GridDraftAction): number {
  const order = Number(action.sequenceNumber);
  return Number.isFinite(order) ? order : Number.MAX_SAFE_INTEGER;
}

function unavailableBeforePick(
  actions: GridDraftAction[],
  teamId: string,
  championId: string,
  spentEntering: string[],
): string[] {
  const orderedActions = [...actions].sort((a, b) => actionOrder(a) - actionOrder(b));
  const ownPick = orderedActions.find(
    (action) =>
      action.type.toLowerCase() === "pick" &&
      action.drafter?.id === teamId &&
      actionChampionId(action) === championId,
  );
  if (!ownPick) return Array.from(new Set(spentEntering));

  const cutoff = actionOrder(ownPick);
  const before = orderedActions
    .filter((action) => actionOrder(action) < cutoff)
    .filter((action) => ["pick", "ban"].includes(action.type.toLowerCase()))
    .map(actionChampionId)
    .filter(Boolean);
  return Array.from(new Set([...spentEntering, ...before]));
}

function rosterKey(gameId: string, teamId: string, playerId: string): string {
  return `${gameId}:${teamId}:${playerId}`;
}

/**
 * Joins per-game final state with the official roster feed. GRID has no role
 * column in this starter; role values are explicitly marked as inferred.
 */
export function extractPlayerGames(
  series: GridSeriesState,
  c9TeamId: string,
  opponentTeamId: string,
  rosterRows: GridRosterEntry[],
): GridPlayerGameRecord[] {
  const teams = series.teams ?? [];
  const c9Team = teams.find((team) => team.id === c9TeamId);
  const opponentTeam = teams.find((team) => team.id === opponentTeamId);
  const opponentId = opponentIdFromTeamName(opponentTeam?.name ?? "");
  if (!c9Team || !opponentTeam || !opponentId) return [];

  const rosterByKey = new Map<string, GridRosterEntry>();
  for (const roster of rosterRows) {
    if (!roster.game_id || !roster.team_id || !roster.player_id) continue;
    rosterByKey.set(rosterKey(roster.game_id, roster.team_id, roster.player_id), roster);
  }
  const draftsByGame = new Map<number, HistoricalDraft>(
    mapSeriesStateToDrafts(series, opponentId).map((draft) => [draft.seriesGameIndex, draft]),
  );
  const games = [...(series.games ?? [])].sort(
    (a, b) => (a.sequenceNumber ?? 0) - (b.sequenceNumber ?? 0),
  );
  const records: GridPlayerGameRecord[] = [];

  games.forEach((game, gameOffset) => {
    const gameIndex = Math.min(5, Math.max(1, gameOffset + 1)) as 1 | 2 | 3 | 4 | 5;
    const spentEntering = draftsByGame.get(gameIndex)?.spentEntering ?? [];
    const gameTimestamp = game.startedAt ?? series.startedAt ?? "";
    const date = gameTimestamp.slice(0, 10) || "unknown";
    const teamDescriptors = [
      { team: "c9" as const, id: c9TeamId },
      { team: "opponent" as const, id: opponentTeamId },
    ];

    for (const descriptor of teamDescriptors) {
      const stateTeam = (game.teams ?? []).find((team) => team.id === descriptor.id);
      if (!stateTeam?.players) continue;
      const playerRows = stateTeam.players.flatMap((player: GridPlayer) => {
        if (!player.id) return [];
        const roster = rosterByKey.get(rosterKey(game.id ?? "", descriptor.id, player.id));
        if (!roster || (roster.participation_status && roster.participation_status.toLowerCase() !== "active")) {
          return [];
        }
        const championName = roster.character_name ?? player.character?.name ?? "";
        if (!championName) return [];
        const championId = championIdFromName(championName);
        registerChampionName(championId, championName);
        const laneMinions = unitCount(player.unitKills, "minion");
        const neutralMonsters = unitCount(player.unitKills, "neutralminion");
        const visionScore = finiteCount(player.visionScore);
        return [
          {
            player,
            roster,
            championId,
            evidence: {
              playerId: player.id,
              championId,
              laneMinions,
              neutralMonsters,
              visionScore,
            },
          },
        ];
      });
      const classifications = classifyRoles(playerRows.map((row) => row.evidence));

      for (const row of playerRows) {
        const classification = classifications.get(row.evidence.playerId) ?? {
          role: null,
          roleSource: "unknown" as const,
        };
        records.push({
          seriesId: series.id,
          opponentId,
          team: descriptor.team,
          playerId: row.evidence.playerId,
          playerName: row.roster.player_name?.trim() || row.player.name?.trim() || "Unknown player",
          gameIndex,
          patch: patchFromGame(game),
          date,
          gameTimestamp,
          championId: row.championId,
          laneMinions: row.evidence.laneMinions,
          neutralMonsters: row.evidence.neutralMonsters,
          visionScore: row.evidence.visionScore,
          role: classification.role,
          roleSource: classification.roleSource,
          spentEntering: [...spentEntering],
          unavailableBeforePick: unavailableBeforePick(
            game.draftActions ?? [],
            descriptor.id,
            row.championId,
            spentEntering,
          ),
        });
      }
    }
  });

  return records;
}