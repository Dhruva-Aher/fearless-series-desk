import { estimateRate, type RateEstimate } from "@/lib/analytics/estimate";

export type SyntheticOpponentId = "northbridge" | "redline";
export type SyntheticScopeId = "opponent-all" | "opponent-split-a" | "opponent-split-b" | "synthetic-league";

export interface SyntheticTeamRecord {
  teamId: string;
  teamName: string;
  side: "blue" | "red";
  bans: string[];
  picks: string[];
  won: boolean;
}

export interface SyntheticGame {
  seriesId: string;
  seriesLabel: string;
  split: "split-a" | "split-b";
  date: string;
  patch: string;
  gameIndex: number;
  home: SyntheticTeamRecord;
  away: SyntheticTeamRecord;
}

export interface SyntheticOpponent {
  id: SyntheticOpponentId;
  name: string;
  styleNote: string;
}

export interface SyntheticChampionStat {
  championId: string;
  banCount: number;
  pickCount: number;
  gamesPlayed: number;
  seriesCount: number;
  availabilityOpportunities: number;
  banRate: RateEstimate;
  pickRate: RateEstimate;
  availabilityAdjustedPickRate: RateEstimate;
  sparseWarning: boolean;
}

export interface SyntheticScopeSummary {
  scope: SyntheticScopeId;
  label: string;
  provenance: "Synthetic historical exercise";
  gamesPlayed: number;
  seriesCount: number;
  teamGames: number;
  dateRange: { from: string; to: string };
  topBans: SyntheticChampionStat[];
  topPicks: SyntheticChampionStat[];
  notes: string[];
}

export interface SyntheticDecisionOption {
  id: string;
  label: string;
  championId: string;
  rationale: string;
}

export interface SyntheticBoundaryView {
  seriesId: string;
  seriesLabel: string;
  opponentId: SyntheticOpponentId;
  opponentName: string;
  stopAfter: number;
  cutoffDate: string;
  visibleGames: SyntheticGame[];
  withheldGames: number;
  spentChampionIds: string[];
  priorHistory: SyntheticScopeSummary;
  baselineHistory: SyntheticScopeSummary;
  decisionOptions: SyntheticDecisionOption[];
  provenance: "Synthetic historical exercise";
  leakageNote: string;
}

export interface SyntheticRevealOutcome {
  revealedGames: SyntheticGame[];
  opponentActuallyBanned: string[];
  opponentActuallyPicked: string[];
  planComparison: Array<{
    optionId: string;
    label: string;
    championId: string;
    bannedOrPickedLater: boolean;
    outcomeNote: string;
  }>;
  evidenceCaveat: string;
}

export const SYNTHETIC_OPPONENTS: readonly SyntheticOpponent[] = [
  {
    id: "northbridge",
    name: "Northbridge Five",
    styleNote: "Fictional engage-oriented squad. Created independently for public coaching demonstrations.",
  },
  {
    id: "redline",
    name: "Redline Athletics",
    styleNote: "Fictional poke-and-scaling squad. Created independently for public coaching demonstrations.",
  },
];

// Entirely fictional, hand-authored series. No real teams, players, or GRID records are used.
const SYNTHETIC_GAMES: readonly SyntheticGame[] = [
  // Split A — Northbridge Five (fictional earlier split)
  {
    seriesId: "syn-nb-1",
    seriesLabel: "Split A · Series 1 · Desk Blue vs Northbridge Five (Bo3)",
    split: "split-a",
    date: "2026-01-10",
    patch: "S1.1",
    gameIndex: 1,
    home: { teamId: "desk", teamName: "Desk Blue", side: "blue", bans: ["sejuani", "orianna", "varus", "braum", "gnar"], picks: ["ksante", "vi", "azir", "jinx", "rakan"], won: true },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "red", bans: ["ziggs", "rumble", "maokai", "ezreal", "lulu"], picks: ["renekton", "skarner", "ahri", "kai_sa", "rell"], won: false },
  },
  {
    seriesId: "syn-nb-1",
    seriesLabel: "Split A · Series 1 · Desk Blue vs Northbridge Five (Bo3)",
    split: "split-a",
    date: "2026-01-10",
    patch: "S1.1",
    gameIndex: 2,
    home: { teamId: "desk", teamName: "Desk Blue", side: "red", bans: ["nocturne", "taliyah", "xayah", "alistar", "ornn"], picks: ["gnar", "wukong", "sylas", "ezreal", "leona"], won: true },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "blue", bans: ["ziggs", "rumble", "leblanc", "aphelios", "braum"], picks: ["aatrox", "poppy", "viktor", "varus", "nautilus"], won: false },
  },
  {
    seriesId: "syn-nb-2",
    seriesLabel: "Split A · Series 2 · Harbor Club vs Northbridge Five (Bo3)",
    split: "split-a",
    date: "2026-01-17",
    patch: "S1.1",
    gameIndex: 1,
    home: { teamId: "harbor", teamName: "Harbor Club", side: "blue", bans: ["skarner", "ahri", "rell", "rumble", "gnar"], picks: ["ornn", "sejuani", "orianna", "varus", "braum"], won: false },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "red", bans: ["ziggs", "maokai", "azir", "jinx", "lulu"], picks: ["ksante", "vi", "taliyah", "kai_sa", "nautilus"], won: true },
  },
  {
    seriesId: "syn-nb-2",
    seriesLabel: "Split A · Series 2 · Harbor Club vs Northbridge Five (Bo3)",
    split: "split-a",
    date: "2026-01-17",
    patch: "S1.1",
    gameIndex: 2,
    home: { teamId: "harbor", teamName: "Harbor Club", side: "red", bans: ["nocturne", "viktor", "ezreal", "alistar", "aatrox"], picks: ["renekton", "xinzhao", "sylas", "aphelios", "rakan"], won: false },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "blue", bans: ["ziggs", "rumble", "ryze", "xayah", "leona"], picks: ["jayce", "poppy", "ahri", "jhin", "rell"], won: true },
  },
  // Split B — Northbridge Five (fictional recent split: priority shifts toward Azir/Orianna)
  {
    seriesId: "syn-nb-3",
    seriesLabel: "Split B · Series 3 · Desk Blue vs Northbridge Five (Bo3)",
    split: "split-b",
    date: "2026-02-07",
    patch: "S1.2",
    gameIndex: 1,
    home: { teamId: "desk", teamName: "Desk Blue", side: "blue", bans: ["vi", "ahri", "nautilus", "poppy", "aatrox"], picks: ["ksante", "maokai", "azir", "varus", "braum"], won: true },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "red", bans: ["orianna", "ziggs", "ryze", "jinx", "lulu"], picks: ["renekton", "skarner", "taliyah", "kai_sa", "rell"], won: false },
  },
  {
    seriesId: "syn-nb-3",
    seriesLabel: "Split B · Series 3 · Desk Blue vs Northbridge Five (Bo3)",
    split: "split-b",
    date: "2026-02-07",
    patch: "S1.2",
    gameIndex: 2,
    home: { teamId: "desk", teamName: "Desk Blue", side: "red", bans: ["sejuani", "viktor", "xayah", "alistar", "gnar"], picks: ["ornn", "xinzhao", "sylas", "ezreal", "rakan"], won: true },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "blue", bans: ["orianna", "leblanc", "rumble", "aphelios", "leona"], picks: ["jayce", "nocturne", "ahri", "jhin", "nautilus"], won: false },
  },
  {
    seriesId: "syn-nb-4",
    seriesLabel: "Split B · Series 4 · Desk Blue vs Northbridge Five (Bo3 decision series)",
    split: "split-b",
    date: "2026-02-21",
    patch: "S1.2",
    gameIndex: 1,
    home: { teamId: "desk", teamName: "Desk Blue", side: "blue", bans: ["skarner", "taliyah", "nautilus", "jayce", "aatrox"], picks: ["ksante", "vi", "azir", "varus", "braum"], won: true },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "red", bans: ["orianna", "ziggs", "rumble", "ezreal", "lulu"], picks: ["renekton", "sejuani", "ahri", "kai_sa", "rell"], won: false },
  },
  {
    seriesId: "syn-nb-4",
    seriesLabel: "Split B · Series 4 · Desk Blue vs Northbridge Five (Bo3 decision series)",
    split: "split-b",
    date: "2026-02-21",
    patch: "S1.2",
    gameIndex: 2,
    home: { teamId: "desk", teamName: "Desk Blue", side: "red", bans: ["nocturne", "viktor", "jhin", "alistar", "gnar"], picks: ["ornn", "maokai", "orianna", "jinx", "rakan"], won: false },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "blue", bans: ["ziggs", "leblanc", "ryze", "aphelios", "leona"], picks: ["camille", "poppy", "sylas", "xayah", "nautilus"], won: true },
  },
  {
    seriesId: "syn-nb-4",
    seriesLabel: "Split B · Series 4 · Desk Blue vs Northbridge Five (Bo3 decision series)",
    split: "split-b",
    date: "2026-02-21",
    patch: "S1.2",
    gameIndex: 3,
    home: { teamId: "desk", teamName: "Desk Blue", side: "blue", bans: ["taliyah", "xinzhao", "bard", "gragas", "karma"], picks: ["gnar", "wukong", "ryze", "ezreal", "milio"], won: false },
    away: { teamId: "northbridge", teamName: "Northbridge Five", side: "red", bans: ["syndra", "rumble", "leblanc", "ziggs", "lulu"], picks: ["aatrox", "viego", "tristana", "caitlyn", "thresh"], won: true },
  },
  // Split A — Redline Athletics (fictional earlier split)
  {
    seriesId: "syn-rl-1",
    seriesLabel: "Split A · Series 1 · Desk Blue vs Redline Athletics (Bo3)",
    split: "split-a",
    date: "2026-01-12",
    patch: "S1.1",
    gameIndex: 1,
    home: { teamId: "desk", teamName: "Desk Blue", side: "blue", bans: ["ezreal", "caitlyn", "bard", "viktor", "jayce"], picks: ["ksante", "vi", "azir", "varus", "rell"], won: false },
    away: { teamId: "redline", teamName: "Redline Athletics", side: "red", bans: ["maokai", "nautilus", "renekton", "kai_sa", "ahri"], picks: ["gnar", "sejuani", "orianna", "ziggs", "braum"], won: true },
  },
  {
    seriesId: "syn-rl-1",
    seriesLabel: "Split A · Series 1 · Desk Blue vs Redline Athletics (Bo3)",
    split: "split-a",
    date: "2026-01-12",
    patch: "S1.1",
    gameIndex: 2,
    home: { teamId: "desk", teamName: "Desk Blue", side: "red", bans: ["tristana", "taliyah", "jhin", "poppy", "aatrox"], picks: ["ornn", "nocturne", "sylas", "jinx", "rakan"], won: false },
    away: { teamId: "redline", teamName: "Redline Athletics", side: "blue", bans: ["maokai", "alistar", "rumble", "xayah", "leblanc"], picks: ["jayce", "skarner", "viktor", "ezreal", "bard"], won: true },
  },
  // Split B — Redline Athletics (fictional recent split)
  {
    seriesId: "syn-rl-2",
    seriesLabel: "Split B · Series 2 · Harbor Club vs Redline Athletics (Bo3)",
    split: "split-b",
    date: "2026-02-09",
    patch: "S1.2",
    gameIndex: 1,
    home: { teamId: "harbor", teamName: "Harbor Club", side: "blue", bans: ["ziggs", "ezreal", "bard", "jayce", "viktor"], picks: ["renekton", "vi", "ahri", "kai_sa", "nautilus"], won: false },
    away: { teamId: "redline", teamName: "Redline Athletics", side: "red", bans: ["maokai", "sejuani", "rumble", "varus", "rakan"], picks: ["gnar", "poppy", "orianna", "caitlyn", "braum"], won: true },
  },
  {
    seriesId: "syn-rl-2",
    seriesLabel: "Split B · Series 2 · Harbor Club vs Redline Athletics (Bo3)",
    split: "split-b",
    date: "2026-02-09",
    patch: "S1.2",
    gameIndex: 2,
    home: { teamId: "harbor", teamName: "Harbor Club", side: "red", bans: ["taliyah", "jhin", "thresh", "aatrox", "skarner"], picks: ["ksante", "xinzhao", "sylas", "jinx", "alistar"], won: false },
    away: { teamId: "redline", teamName: "Redline Athletics", side: "blue", bans: ["karma", "azir", "leblanc", "xayah", "leona"], picks: ["gragas", "nocturne", "tristana", "ezreal", "lulu"], won: true },
  },
  {
    seriesId: "syn-rl-3",
    seriesLabel: "Split B · Series 3 · Desk Blue vs Redline Athletics (Bo3 decision series)",
    split: "split-b",
    date: "2026-02-23",
    patch: "S1.2",
    gameIndex: 1,
    home: { teamId: "desk", teamName: "Desk Blue", side: "blue", bans: ["ziggs", "viktor", "bard", "gnar", "poppy"], picks: ["ksante", "vi", "azir", "varus", "rell"], won: false },
    away: { teamId: "redline", teamName: "Redline Athletics", side: "red", bans: ["maokai", "nautilus", "rumble", "kai_sa", "ahri"], picks: ["jayce", "sejuani", "orianna", "ezreal", "braum"], won: true },
  },
  {
    seriesId: "syn-rl-3",
    seriesLabel: "Split B · Series 3 · Desk Blue vs Redline Athletics (Bo3 decision series)",
    split: "split-b",
    date: "2026-02-23",
    patch: "S1.2",
    gameIndex: 2,
    home: { teamId: "desk", teamName: "Desk Blue", side: "red", bans: ["caitlyn", "tristana", "thresh", "aatrox", "skarner"], picks: ["ornn", "xinzhao", "sylas", "jinx", "rakan"], won: false },
    away: { teamId: "redline", teamName: "Redline Athletics", side: "blue", bans: ["maokai", "alistar", "leblanc", "xayah", "leona"], picks: ["renekton", "nocturne", "taliyah", "jhin", "lulu"], won: true },
  },
];

function summarizeGames(
  games: readonly SyntheticGame[],
  targetTeamId: string | null,
  scope: SyntheticScopeId,
  label: string,
): SyntheticScopeSummary {
  const spentBySeries = new Map<string, Set<string>>();
  const ordered = [...games].sort(
    (a, b) => a.date.localeCompare(b.date) || a.seriesId.localeCompare(b.seriesId) || a.gameIndex - b.gameIndex,
  );
  const seriesSet = new Set<string>();
  const banCounts = new Map<string, number>();
  const pickCounts = new Map<string, number>();
  const oppCounts = new Map<string, number>();
  const seriesByChamp = new Map<string, Set<string>>();
  let teamGames = 0;

  for (const game of ordered) {
    seriesSet.add(game.seriesId);
    const spent = spentBySeries.get(game.seriesId) ?? new Set<string>();
    const teams = targetTeamId
      ? [game.home, game.away].filter((t) => t.teamId === targetTeamId)
      : [game.home, game.away];

    for (const side of teams) {
      teamGames += 1;
      for (const id of side.bans) {
        banCounts.set(id, (banCounts.get(id) ?? 0) + 1);
        const s = seriesByChamp.get(id) ?? new Set<string>();
        s.add(game.seriesId);
        seriesByChamp.set(id, s);
      }
      for (const id of side.picks) {
        pickCounts.set(id, (pickCounts.get(id) ?? 0) + 1);
        const s = seriesByChamp.get(id) ?? new Set<string>();
        s.add(game.seriesId);
        seriesByChamp.set(id, s);
      }
    }

    // Track availability opportunities strictly for champions observed in this scope.
    const observed = new Set([...banCounts.keys(), ...pickCounts.keys()]);
    for (const side of teams) {
      for (const id of observed) {
        if (!spent.has(id) && !side.bans.includes(id)) {
          oppCounts.set(id, (oppCounts.get(id) ?? 0) + 1);
        }
      }
    }
    for (const id of [...game.home.picks, ...game.away.picks]) spent.add(id);
    spentBySeries.set(game.seriesId, spent);
  }

  const allChampions = [...new Set([...banCounts.keys(), ...pickCounts.keys()])].sort((a, b) => a.localeCompare(b));
  const stats: SyntheticChampionStat[] = allChampions.map((championId) => {
    const banCount = banCounts.get(championId) ?? 0;
    const pickCount = pickCounts.get(championId) ?? 0;
    const availabilityOpportunities = Math.max(pickCount, oppCounts.get(championId) ?? 0);
    return {
      championId,
      banCount,
      pickCount,
      gamesPlayed: teamGames,
      seriesCount: seriesByChamp.get(championId)?.size ?? 0,
      availabilityOpportunities,
      banRate: estimateRate(banCount, teamGames),
      pickRate: estimateRate(pickCount, teamGames),
      availabilityAdjustedPickRate: estimateRate(pickCount, availabilityOpportunities),
      sparseWarning: teamGames < 6 || seriesSet.size < 3,
    };
  });

  const dates = ordered.map((g) => g.date);
  return {
    scope,
    label,
    provenance: "Synthetic historical exercise",
    gamesPlayed: ordered.length,
    seriesCount: seriesSet.size,
    teamGames,
    dateRange: { from: dates[0] ?? "", to: dates[dates.length - 1] ?? "" },
    topBans: [...stats].sort((a, b) => b.banCount - a.banCount || a.championId.localeCompare(b.championId)).slice(0, 6),
    topPicks: [...stats].sort((a, b) => b.pickCount - a.pickCount || a.championId.localeCompare(b.championId)).slice(0, 6),
    notes: [
      "Fictional hand-authored dataset with zero GRID match records.",
      "Denominators stay separate: games played, independent series, and availability opportunities.",
      "Observed historical rates include 95% Wilson intervals and are not predictive probabilities.",
    ],
  };
}

export function listSyntheticSeries(opponentId: SyntheticOpponentId) {
  const bySeries = new Map<string, { seriesId: string; label: string; date: string; split: "split-a" | "split-b"; games: number }>();
  for (const game of SYNTHETIC_GAMES) {
    if (game.away.teamId !== opponentId && game.home.teamId !== opponentId) continue;
    const existing = bySeries.get(game.seriesId) ?? {
      seriesId: game.seriesId,
      label: game.seriesLabel,
      date: game.date,
      split: game.split,
      games: 0,
    };
    existing.games += 1;
    bySeries.set(game.seriesId, existing);
  }
  return [...bySeries.values()].sort((a, b) => b.date.localeCompare(a.date) || a.seriesId.localeCompare(b.seriesId));
}

export function buildSyntheticScopeSummary(opponentId: SyntheticOpponentId, scope: SyntheticScopeId): SyntheticScopeSummary {
  const opponent = SYNTHETIC_OPPONENTS.find((o) => o.id === opponentId)!;
  if (scope === "synthetic-league") {
    return summarizeGames(SYNTHETIC_GAMES, null, scope, "Synthetic league baseline (all fictional teams)");
  }
  const oppGames = SYNTHETIC_GAMES.filter((g) => g.away.teamId === opponentId || g.home.teamId === opponentId);
  if (scope === "opponent-split-a") {
    return summarizeGames(
      oppGames.filter((g) => g.split === "split-a"),
      opponentId,
      scope,
      `${opponent.name} · Split A (earlier synthetic period)`,
    );
  }
  if (scope === "opponent-split-b") {
    return summarizeGames(
      oppGames.filter((g) => g.split === "split-b"),
      opponentId,
      scope,
      `${opponent.name} · Split B (recent synthetic period)`,
    );
  }
  return summarizeGames(oppGames, opponentId, scope, `${opponent.name} · All synthetic series`);
}

export function buildSyntheticBoundaryView(
  opponentId: SyntheticOpponentId,
  seriesId: string,
  stopAfter: number,
): SyntheticBoundaryView {
  const opponent = SYNTHETIC_OPPONENTS.find((o) => o.id === opponentId)!;
  const seriesGames = SYNTHETIC_GAMES
    .filter((g) => g.seriesId === seriesId)
    .sort((a, b) => a.gameIndex - b.gameIndex);
  const clampedStop = Math.max(1, Math.min(stopAfter, Math.max(1, seriesGames.length - 1)));
  const visibleGames = seriesGames.slice(0, clampedStop);
  const withheldGames = Math.max(0, seriesGames.length - visibleGames.length);
  const cutoffDate = seriesGames[0]?.date ?? "";

  // Strictly earlier series only: target series games and same-day games never enter training!
  const earlierOppGames = SYNTHETIC_GAMES.filter(
    (g) => g.date < cutoffDate && g.seriesId !== seriesId && (g.away.teamId === opponentId || g.home.teamId === opponentId),
  );
  const earlierLeagueGames = SYNTHETIC_GAMES.filter(
    (g) => g.date < cutoffDate && g.seriesId !== seriesId,
  );
  const priorHistory = summarizeGames(
    earlierOppGames,
    opponentId,
    "opponent-all",
    `${opponent.name} strictly before ${cutoffDate}`,
  );
  const baselineHistory = summarizeGames(
    earlierLeagueGames,
    null,
    "synthetic-league",
    `Synthetic league strictly before ${cutoffDate}`,
  );
  const spentChampionIds = [...new Set(visibleGames.flatMap((g) => [...g.home.picks, ...g.away.picks]))].sort((a, b) => a.localeCompare(b));
  const spentSet = new Set(spentChampionIds);
  const fallbackPool = [
    "ziggs",
    "orianna",
    "rumble",
    "maokai",
    "nautilus",
    "varus",
    "alistar",
    "sejuani",
    "tristana",
    "viktor",
    "ezreal",
    "leblanc",
  ];
  const topPriorBan = priorHistory.topBans.find((row) => !spentSet.has(row.championId));
  const originalChampionId = topPriorBan?.championId
    ?? fallbackPool.find((id) => !spentSet.has(id))
    ?? "taliyah";
  const altPick = priorHistory.topPicks.find(
    (row) => !spentSet.has(row.championId) && row.championId !== originalChampionId,
  );
  const alternativeChampionId = altPick?.championId
    ?? fallbackPool.find((id) => !spentSet.has(id) && id !== originalChampionId)
    ?? "poppy";

  const decisionOptions: SyntheticDecisionOption[] = [
    {
      id: "plan-original",
      label: topPriorBan
        ? `Original plan: prepare around opponent's top earlier ban (${originalChampionId})`
        : `Original plan: unspent comfort priority (${originalChampionId})`,
      championId: originalChampionId,
      rationale: topPriorBan
        ? "Follows the highest observed pre-boundary ban frequency that remains unspent."
        : "No unspent pre-boundary ban data is available; defaults to an unspent comfort option.",
    },
    {
      id: "plan-alternative",
      label: `Alternative plan: shift focus to ${alternativeChampionId} priority`,
      championId: alternativeChampionId,
      rationale: "Diversifies preparation in case the earlier headline ban shifts in the recent patch.",
    },
  ];

  return {
    seriesId,
    seriesLabel: seriesGames[0]?.seriesLabel ?? seriesId,
    opponentId,
    opponentName: opponent.name,
    stopAfter: clampedStop,
    cutoffDate,
    visibleGames,
    withheldGames,
    spentChampionIds,
    priorHistory,
    baselineHistory,
    decisionOptions,
    provenance: "Synthetic historical exercise",
    leakageNote: `History is frozen strictly before ${cutoffDate}. Neither this series nor same-day synthetic games enter the prior counts.`,
  };
}

export function revealSyntheticOutcome(
  opponentId: SyntheticOpponentId,
  seriesId: string,
  stopAfter: number,
  chosenOptionId: string,
): SyntheticRevealOutcome {
  const view = buildSyntheticBoundaryView(opponentId, seriesId, stopAfter);
  const seriesGames = SYNTHETIC_GAMES
    .filter((g) => g.seriesId === seriesId)
    .sort((a, b) => a.gameIndex - b.gameIndex);
  const revealedGames = seriesGames.slice(view.stopAfter);
  const opponentSides = revealedGames.map((g) => (g.away.teamId === opponentId ? g.away : g.home));
  const opponentActuallyBanned = [...new Set(opponentSides.flatMap((s) => s.bans))].sort((a, b) => a.localeCompare(b));
  const opponentActuallyPicked = [...new Set(opponentSides.flatMap((s) => s.picks))].sort((a, b) => a.localeCompare(b));

  const planComparison = view.decisionOptions.map((option) => {
    const appeared = opponentActuallyBanned.includes(option.championId) || opponentActuallyPicked.includes(option.championId);
    const chosen = option.id === chosenOptionId;
    return {
      optionId: option.id,
      label: `${chosen ? "[Selected] " : ""}${option.label}`,
      championId: option.championId,
      bannedOrPickedLater: appeared,
      outcomeNote: appeared
        ? `${option.championId} appeared in the revealed synthetic game(s). This single series does not prove the earlier rate caused it.`
        : `${option.championId} did not appear in the revealed synthetic game(s). Historical frequency is not a guarantee.`,
    };
  });

  return {
    revealedGames,
    opponentActuallyBanned,
    opponentActuallyPicked,
    planComparison,
    evidenceCaveat:
      "Synthetic reveal only. Demonstrates leakage-free decision timing and small-sample uncertainty—not real professional draft prediction or match-win causality.",
  };
}
