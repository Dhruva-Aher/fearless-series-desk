import { championIdFromName, registerChampionName } from "@/lib/data/champions";
import type { HistoricalDraft, Side } from "@/lib/types";

export interface GridDraftAction {
  type: string;
  sequenceNumber?: string | number;
  drafter?: { id?: string; type?: string };
  draftable?: { id?: string; name?: string; type?: string };
}

export interface GridUnitKill {
  unitName?: string;
  count?: number;
}

export interface GridPlayer {
  id?: string;
  name?: string;
  participationStatus?: string;
  character?: { id?: string; name?: string } | null;
  unitKills?: GridUnitKill[];
  visionScore?: number | null;
}

export interface GridGameTeam {
  id?: string;
  name?: string;
  side?: string;
  won?: boolean;
  firstKill?: boolean;
  objectives?: Array<{ type?: string; completedFirst?: boolean }>;
  players?: GridPlayer[];
}

export interface GridGame {
  id?: string;
  sequenceNumber?: number;
  titleVersion?: { name?: string } | null;
  startedAt?: string | null;
  draftActions?: GridDraftAction[];
  teams?: GridGameTeam[];
}

export interface GridSeriesState {
  id: string;
  startedAt?: string | null;
  format?: string | null;
  valid?: boolean;
  teams?: Array<{ id?: string; name?: string; won?: boolean }>;
  games?: GridGame[];
}

function isC9Name(name: string | undefined): boolean {
  const n = (name ?? "").toLowerCase();
  return n.includes("cloud9") || n === "c9" || n.startsWith("c9 ");
}

const OPPONENT_ALIASES: Array<{ id: string; needles: string[] }> = [
  { id: "fly", needles: ["flyquest", "fly"] },
  { id: "tl", needles: ["team liquid", "liquid", "tl"] },
  { id: "t100", needles: ["100 thieves", "100t", "100"] },
  { id: "lyon", needles: ["lyon"] },
  { id: "sr", needles: ["shopify"] },
  { id: "dsg", needles: ["disguised"] },
  { id: "dig", needles: ["dignitas"] },
  { id: "sen", needles: ["sentinels"] },
  { id: "loud", needles: ["loud"] },
];

function opponentIdFromName(name: string | undefined): string | null {
  const n = (name ?? "").toLowerCase().trim();
  if (!n) return null;
  for (const alias of OPPONENT_ALIASES) {
    if (alias.needles.some((needle) => n === needle || n.includes(needle))) {
      return alias.id;
    }
  }
  return null;
}

function asSide(value: string | undefined): Side {
  return value?.toLowerCase() === "red" ? "red" : "blue";
}

function patchFromGame(game: GridGame): string {
  const raw = game.titleVersion?.name ?? "";
  const match = raw.match(/(\d+\.\d+)/);
  return match?.[1] ?? "unknown";
}

/**
 * Map one GRID Series State payload into HistoricalDraft rows for C9 vs opponent.
 * Unknown champions are kept as normalized names so live data is not dropped.
 */
export function mapSeriesStateToDrafts(
  series: GridSeriesState,
  expectedOpponentId?: string,
): HistoricalDraft[] {
  const teams = series.teams ?? [];
  const c9 = teams.find((t) => isC9Name(t.name));
  const opp = teams.find((t) => t.id !== c9?.id) ?? teams.find((t) => !isC9Name(t.name));
  if (!c9?.id || !opp?.id) return [];

  const opponentId = opponentIdFromName(opp.name);
  if (!opponentId) return [];
  if (expectedOpponentId && opponentId !== expectedOpponentId) return [];

  const spent: string[] = [];
  const drafts: HistoricalDraft[] = [];

  const games = [...(series.games ?? [])].sort(
    (a, b) => (a.sequenceNumber ?? 0) - (b.sequenceNumber ?? 0),
  );

  games.forEach((game, index) => {
    const actions = [...(game.draftActions ?? [])].sort((a, b) =>
      String(a.sequenceNumber ?? "").localeCompare(String(b.sequenceNumber ?? ""), undefined, {
        numeric: true,
      }),
    );
    if (actions.length === 0) return;

    const ourBans: string[] = [];
    const opponentBans: string[] = [];
    const ourPicks: string[] = [];
    const opponentPicks: string[] = [];

    for (const action of actions) {
      const rawName = action.draftable?.name ?? action.draftable?.id ?? "";
      const champ = championIdFromName(rawName);
      if (!champ) continue;
      if (action.draftable?.name) registerChampionName(champ, action.draftable.name);
      const drafterId = action.drafter?.id;
      const ours = drafterId === c9.id;
      const kind = action.type.toLowerCase();
      if (kind === "ban") {
        (ours ? ourBans : opponentBans).push(champ);
      } else if (kind === "pick") {
        (ours ? ourPicks : opponentPicks).push(champ);
      }
    }

    const c9GameTeam = (game.teams ?? []).find((t) => t.id === c9.id);
    const seriesGameIndex = Math.min(5, Math.max(1, index + 1)) as 1 | 2 | 3 | 4 | 5;
    const date = (game.startedAt ?? series.startedAt ?? "").slice(0, 10);

    drafts.push({
      matchId: `${series.id}-g${seriesGameIndex}`,
      opponentId,
      patch: patchFromGame(game),
      date: date || "unknown",
      seriesGameIndex,
      side: asSide(c9GameTeam?.side),
      result: c9GameTeam?.won ? "win" : "loss",
      ourBans,
      opponentBans,
      ourPicks,
      opponentPicks,
      spentEntering: [...spent],
    });

    for (const pick of [...ourPicks, ...opponentPicks]) {
      if (!spent.includes(pick)) spent.push(pick);
    }
  });

  return drafts;
}

export function opponentIdFromTeamName(name: string): string | null {
  return opponentIdFromName(name);
}

export function isCloud9TeamName(name: string): boolean {
  return isC9Name(name);
}
