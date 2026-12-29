import { championIdFromName } from "@/lib/data/champions";
import { isCloud9TeamName, type GridSeriesState } from "./map";

export interface CorpusDraftAction {
  order: number;
  type: "ban" | "pick";
  teamName: string;
  championId: string;
}

export interface CorpusTeamGame {
  teamName: string;
  side: "blue" | "red";
  won: boolean;
  bans: string[];
  picks: string[];
  firstKill: boolean | null;
  firstObjectives: string[];
  firstTower: boolean | null;
  firstVoidGrub: boolean | null;
  jungleChampionId: string | null;
  jungleInference: "neutral-minion-gap" | "unknown";
}

export interface CorpusGame {
  seriesKey: string;
  date: string;
  patch: string;
  gameIndex: number;
  format: string;
  teams: [CorpusTeamGame, CorpusTeamGame];
  actions: CorpusDraftAction[];
  draftOrderAvailable: boolean;
}

export interface CorpusQualityReport {
  filesScanned: number;
  filesMissing: number;
  filesUnreadable: number;
  eligibleGames: number;
  excludedGames: number;
  exclusionReasons: Record<string, number>;
  series: number;
  validSeries: number;
  organizations: number;
  playersObserved: number;
  uniquePlayers: number;
  patches: string[];
  competitions: string[];
  dateRange: { from: string; to: string };
  gamesWithDraftOrder: number;
  gamesWithPlayerCharacters: number;
  gamesWithMacroEvents: number;
  c9Games: number;
  c9GamesMappedByCurrentSnapshot: number;
  c9Series: number;
}

function bump(reasons: Record<string, number>, reason: string) {
  reasons[reason] = (reasons[reason] ?? 0) + 1;
}

function patchFrom(raw: string | undefined): string {
  const match = (raw ?? "").match(/(\d+\.\d+)/);
  return match?.[1] ?? "unknown";
}

function asSide(value: string | undefined): "blue" | "red" {
  return value?.toLowerCase() === "red" ? "red" : "blue";
}

interface LooseTeam {
  id?: string;
  name?: string;
  side?: string;
  won?: boolean;
  firstKill?: boolean;
  players?: Array<{
    id?: string;
    name?: string;
    character?: { name?: string } | null;
    unitKills?: Array<{ unitName?: string; count?: number }>;
  }>;
  objectives?: Array<{ type?: string; completedFirst?: boolean }>;
}

const MIN_JUNGLE_NEUTRAL_KILLS = 3;
const MIN_JUNGLE_GAP = 2;

function exclusiveFirst(teams: LooseTeam[], type: string, team: LooseTeam): boolean | null {
  const flags = teams.map((candidate) => {
    const objective = (candidate.objectives ?? []).find((item) => item.type === type);
    return objective?.completedFirst;
  });
  const winners = flags.filter((flag) => flag === true).length;
  if (winners !== 1) return null;
  const own = (team.objectives ?? []).find((item) => item.type === type)?.completedFirst;
  if (own === true) return true;
  if (own === false) return false;
  return null;
}

function inferJungleChampion(players: LooseTeam["players"]): string | null {
  const rows = (players ?? []).flatMap((player) => {
    const championId = championIdFromName(player.character?.name ?? "");
    const neutral = (player.unitKills ?? [])
      .filter((unit) => unit.unitName?.toLowerCase() === "neutralminion")
      .reduce((total, unit) => total + (typeof unit.count === "number" ? unit.count : 0), 0);
    return championId ? [{ championId, neutral }] : [];
  });
  if (rows.length !== 5) return null;
  const ranked = [...rows].sort((a, b) => b.neutral - a.neutral || a.championId.localeCompare(b.championId));
  const lead = ranked[0];
  const runnerUp = ranked[1];
  if (!lead || lead.neutral < MIN_JUNGLE_NEUTRAL_KILLS) return null;
  if (lead.neutral - (runnerUp?.neutral ?? 0) < MIN_JUNGLE_GAP) return null;
  return lead.championId;
}

interface LooseGame {
  sequenceNumber?: number;
  titleVersion?: { name?: string } | null;
  startedAt?: string | null;
  draftActions?: Array<{
    type?: string;
    sequenceNumber?: string | number;
    drafter?: { id?: string };
    draftable?: { name?: string; id?: string };
  }>;
  teams?: LooseTeam[];
}

export function mapSeriesToCorpusGames(
  series: GridSeriesState,
  seriesKey: string,
): { games: CorpusGame[]; exclusions: Record<string, number>; players: string[]; gamesWithCharacters: number } {
  const exclusions: Record<string, number> = {};
  const games: CorpusGame[] = [];
  const players = new Set<string>();
  let gamesWithCharacters = 0;
  const looseGames = [...((series.games ?? []) as LooseGame[])].sort(
    (a, b) => (a.sequenceNumber ?? 0) - (b.sequenceNumber ?? 0),
  );
  if (series.valid === false) {
    bump(exclusions, "series-marked-invalid");
    return { games, exclusions, players: [], gamesWithCharacters: 0 };
  }
  const teamNames = (series.teams ?? []).map((team) => team.name ?? "").filter(Boolean);
  if (teamNames.length < 2) {
    bump(exclusions, "missing-teams");
    return { games, exclusions, players: [], gamesWithCharacters: 0 };
  }

  looseGames.forEach((game, index) => {
    const teams = game.teams ?? [];
    if (teams.length < 2) {
      bump(exclusions, "incomplete-teams");
      return;
    }
    const actions = [...(game.draftActions ?? [])].sort((a, b) =>
      String(a.sequenceNumber ?? "").localeCompare(String(b.sequenceNumber ?? ""), undefined, { numeric: true }),
    );
    if (actions.length === 0) {
      bump(exclusions, "missing-draft-actions");
      return;
    }
    let gameHasCharacters = false;
    const mappedTeams = teams.slice(0, 2).map((team) => {
      const bans: string[] = [];
      const picks: string[] = [];
      for (const action of actions) {
        if (action.drafter?.id !== team.id) continue;
        const championId = championIdFromName(action.draftable?.name ?? action.draftable?.id ?? "");
        if (!championId) continue;
        if ((action.type ?? "").toLowerCase() === "ban") bans.push(championId);
        if ((action.type ?? "").toLowerCase() === "pick") picks.push(championId);
      }
      let sawCharacter = false;
      for (const player of team.players ?? []) {
        if (player.id) players.add(player.id);
        else if (player.name) players.add(`name:${player.name}`);
        if (player.character?.name) sawCharacter = true;
      }
      if (sawCharacter) gameHasCharacters = true;
      const firstObjectives = (team.objectives ?? [])
        .filter((objective) => objective.completedFirst && objective.type)
        .map((objective) => objective.type as string);
      const jungleChampionId = inferJungleChampion(team.players);
      return {
        teamName: team.name ?? "unknown",
        side: asSide(team.side),
        won: Boolean(team.won),
        bans,
        picks,
        firstKill: typeof team.firstKill === "boolean" ? team.firstKill : null,
        firstObjectives,
        firstTower: exclusiveFirst(teams, "destroyTower", team),
        firstVoidGrub: exclusiveFirst(teams, "slayVoidGrub", team),
        jungleChampionId,
        jungleInference: jungleChampionId ? "neutral-minion-gap" : "unknown",
      };
    }) as [CorpusTeamGame, CorpusTeamGame];

    if (mappedTeams[0].picks.length !== 5 || mappedTeams[1].picks.length !== 5) {
      bump(exclusions, "incomplete-picks");
      return;
    }

    const draftActions: CorpusDraftAction[] = actions.flatMap((action, actionIndex) => {
      const championId = championIdFromName(action.draftable?.name ?? action.draftable?.id ?? "");
      const team = teams.find((candidate) => candidate.id === action.drafter?.id);
      const type = (action.type ?? "").toLowerCase();
      if (!championId || !team?.name || (type !== "ban" && type !== "pick")) return [];
      return [{
        order: Number(action.sequenceNumber ?? actionIndex + 1),
        type,
        teamName: team.name,
        championId,
      }];
    });

    if (gameHasCharacters) gamesWithCharacters += 1;

    games.push({
      seriesKey,
      date: (game.startedAt ?? series.startedAt ?? "").slice(0, 10) || "unknown",
      patch: patchFrom(game.titleVersion?.name),
      gameIndex: index + 1,
      format: series.format ?? "unknown",
      teams: mappedTeams,
      actions: draftActions,
      draftOrderAvailable: draftActions.length >= 20,
    });
  });

  return { games, exclusions, players: [...players], gamesWithCharacters };
}

export function emptyQuality(): CorpusQualityReport {
  return {
    filesScanned: 0,
    filesMissing: 0,
    filesUnreadable: 0,
    eligibleGames: 0,
    excludedGames: 0,
    exclusionReasons: {},
    series: 0,
    validSeries: 0,
    organizations: 0,
    playersObserved: 0,
    uniquePlayers: 0,
    patches: [],
    competitions: [],
    dateRange: { from: "", to: "" },
    gamesWithDraftOrder: 0,
    gamesWithPlayerCharacters: 0,
    gamesWithMacroEvents: 0,
    c9Games: 0,
    c9GamesMappedByCurrentSnapshot: 0,
    c9Series: 0,
  };
}

export function accumulateQuality(
  report: CorpusQualityReport,
  games: CorpusGame[],
  exclusions: Record<string, number>,
  organizations: Set<string>,
  patches: Set<string>,
  dates: string[],
  playerCount: number,
  gamesWithCharacters: number,
): void {
  for (const [reason, count] of Object.entries(exclusions)) {
    report.exclusionReasons[reason] = (report.exclusionReasons[reason] ?? 0) + count;
    report.excludedGames += count;
  }
  report.playersObserved += playerCount;
  for (const game of games) {
    report.eligibleGames += 1;
    if (game.draftOrderAvailable) report.gamesWithDraftOrder += 1;
    if (game.teams.some((team) => team.firstKill !== null || team.firstObjectives.length > 0)) {
      report.gamesWithMacroEvents += 1;
    }
    void playerCount;
    for (const team of game.teams) organizations.add(team.teamName);
    patches.add(game.patch);
    if (game.date !== "unknown") dates.push(game.date);
    if (game.teams.some((team) => isCloud9TeamName(team.teamName))) report.c9Games += 1;
  }
  report.gamesWithPlayerCharacters += gamesWithCharacters;
}

export interface TeamScopeSummary {
  teamName: string;
  games: number;
  wins: number;
  firstBlood: number;
  firstBloodSample: number;
  topPicks: Array<{ championId: string; count: number }>;
  topBans: Array<{ championId: string; count: number }>;
}

export function summarizeTeamScope(games: CorpusGame[], teamName: string): TeamScopeSummary {
  const picks = new Map<string, number>();
  const bans = new Map<string, number>();
  let played = 0;
  let wins = 0;
  let firstBlood = 0;
  let firstBloodSample = 0;
  for (const game of games) {
    const team = game.teams.find((candidate) => candidate.teamName === teamName);
    if (!team) continue;
    played += 1;
    if (team.won) wins += 1;
    if (team.firstKill !== null) {
      firstBloodSample += 1;
      if (team.firstKill) firstBlood += 1;
    }
    for (const championId of team.picks) picks.set(championId, (picks.get(championId) ?? 0) + 1);
    for (const championId of team.bans) bans.set(championId, (bans.get(championId) ?? 0) + 1);
  }
  const rank = (counts: Map<string, number>) => [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([championId, count]) => ({ championId, count }));
  return {
    teamName,
    games: played,
    wins,
    firstBlood,
    firstBloodSample,
    topPicks: rank(picks),
    topBans: rank(bans),
  };
}
