export type Side = "blue" | "red";
export type PoolDepth = "main" | "pocket" | "none";
export type SeriesFormat = "Bo3" | "Bo5";
export type CompetitiveRole = "top" | "jungle" | "mid" | "bot" | "support";

export interface ChampionRef {
  id: string;
  name: string;
  roles: CompetitiveRole[];
}

export interface DraftAction {
  type: "ban" | "pick";
  team: "us" | "opponent";
  championId: string;
  order: number;
}

export interface HistoricalDraft {
  matchId: string;
  opponentId: string;
  patch: string;
  date: string;
  seriesGameIndex: 1 | 2 | 3 | 4 | 5;
  side: Side;
  result: "win" | "loss";
  ourBans: string[];
  opponentBans: string[];
  ourPicks: string[];
  opponentPicks: string[];
  /** Champions already spent entering this Fearless game (prior picks in series). */
  spentEntering: string[];
}

export interface OpponentProfile {
  id: string;
  name: string;
  shortName: string;
  region: string;
}

export interface PlayerPoolEntry {
  player: string;
  role: CompetitiveRole;
  champions: Record<string, PoolDepth>;
}

export interface TendencyStat {
  championId: string;
  count: number;
  sampleSize: number;
  rate: number;
  byGameIndex: Partial<Record<1 | 2 | 3 | 4 | 5, { count: number; sampleSize: number; rate: number }>>;
}

export interface TendencyPack {
  opponentId: string;
  patchFilter: string | "all";
  matchCount: number;
  dateRange: { from: string; to: string };
  topBans: TendencyStat[];
  topPicks: TendencyStat[];
  blindPriorities: TendencyStat[];
  answersAfterBan: Array<{
    bannedChampionId: string;
    answerChampionId: string;
    count: number;
    sampleSize: number;
    rate: number;
  }>;
  gameIndexShiftNotes: string[];
}

export interface GamePlan {
  gameIndex: 1 | 2 | 3 | 4 | 5;
  priorityBans: string[];
  plannedPicks: string[];
  /** Opponent picks this game — spent with ours under Fearless. */
  opponentPicks: string[];
  /** Bans the opponent actually made in this game. Coach-recorded; never inferred from priorityBans. */
  opponentBans?: string[];
  winCondition: string;
  notes: string;
  /** Contingency: if key champ is banned/spent, use these instead */
  branchIfDenied: Array<{ denied: string; replaceWith: string }>;
}

export interface SeriesState {
  format: SeriesFormat;
  opponentId: string;
  patch: string;
  /** Champions picked in completed/current games — unavailable for rest of series */
  spentChampions: string[];
  /** Games whose picks have been locked into spentChampions. */
  lockedGames?: GamePlan["gameIndex"][];
  games: GamePlan[];
  activeGameIndex: 1 | 2 | 3 | 4 | 5;
}
