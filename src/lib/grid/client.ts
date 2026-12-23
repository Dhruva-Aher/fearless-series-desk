import type { GridSeriesState } from "./map";
import { isCloud9TeamName, opponentIdFromTeamName } from "./map";

const CENTRAL_DATA_URL = "https://api-op.grid.gg/central-data/graphql";
const SERIES_STATE_URL =
  "https://api-op.grid.gg/live-data-feed/series-state/graphql";

const LOL_TITLE_HINTS = ["league of legends", "lol", "league"];

interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message?: string }>;
}

async function gridQuery<T>(
  url: string,
  apiKey: string,
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`GRID HTTP ${res.status} from ${url}`);
  }

  const json = (await res.json()) as GraphQLResponse<T>;
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message ?? "GRID error").join("; "));
  }
  if (!json.data) {
    throw new Error("GRID returned an empty payload");
  }
  return json.data;
}

export async function findLolTitleId(apiKey: string): Promise<string> {
  const data = await gridQuery<{ titles: Array<{ id: string; name: string }> }>(
    CENTRAL_DATA_URL,
    apiKey,
    `query Titles { titles { id name } }`,
  );
  const match = data.titles.find((t) =>
    LOL_TITLE_HINTS.some((hint) => t.name.toLowerCase().includes(hint)),
  );
  if (!match) {
    throw new Error("GRID titles list did not include League of Legends");
  }
  return match.id;
}

interface SeriesNode {
  id: string;
  startTimeScheduled?: string;
  teams?: Array<{ baseInfo?: { id?: string; name?: string } }>;
}

export async function findC9SeriesIds(
  apiKey: string,
  titleId: string,
  opponentId: string,
  limit = 8,
): Promise<string[]> {
  const tournaments = await gridQuery<{
    tournaments: { edges: Array<{ node: { id: string; name: string } }> };
  }>(
    CENTRAL_DATA_URL,
    apiKey,
    `query Tournaments($titleId: ID!) {
      tournaments(filter: { title: { id: { in: [$titleId] } } }) {
        edges { node { id name } }
      }
    }`,
    { titleId },
  );

  const tournamentIds = tournaments.tournaments.edges
    .map((e) => e.node.id)
    .slice(0, 12);
  if (tournamentIds.length === 0) return [];

  const series = await gridQuery<{
    allSeries: { edges: Array<{ node: SeriesNode }> };
  }>(
    CENTRAL_DATA_URL,
    apiKey,
    `query AllSeries($tournamentIds: [ID!]) {
      allSeries(
        filter: { tournament: { id: { in: $tournamentIds }, includeChildren: { equals: true } } }
        orderBy: StartTimeScheduled
      ) {
        edges {
          node {
            id
            startTimeScheduled
            teams { baseInfo { id name } }
          }
        }
      }
    }`,
    { tournamentIds },
  );

  const ids: string[] = [];
  for (const edge of [...series.allSeries.edges].reverse()) {
    const names = (edge.node.teams ?? []).map((t) => t.baseInfo?.name ?? "");
    const hasC9 = names.some((n) => isCloud9TeamName(n));
    const hasOpp = names.some((n) => opponentIdFromTeamName(n) === opponentId);
    if (hasC9 && hasOpp) ids.push(edge.node.id);
    if (ids.length >= limit) break;
  }
  return ids;
}

const SERIES_STATE_QUERY = `
query SeriesState($id: ID!) {
  seriesState(id: $id) {
    id
    startedAt
    format
    teams { id name won }
    games {
      id
      sequenceNumber
      startedAt
      titleVersion { name }
      teams { id name side won }
      draftActions {
        type
        sequenceNumber
        drafter { id type }
        draftable { id name type }
      }
    }
  }
}`;

const SERIES_STATE_QUERY_FALLBACK = `
query SeriesState($id: ID!) {
  seriesState(id: $id) {
    id
    startedAt
    format
    teams { id name won }
    games {
      id
      sequenceNumber
      startedAt
      teams { id name side won }
      draftActions {
        type
        sequenceNumber
        drafter { id type }
        draftable { id name type }
      }
    }
  }
}`;

export async function fetchSeriesState(
  apiKey: string,
  seriesId: string,
): Promise<GridSeriesState | null> {
  try {
    const data = await gridQuery<{ seriesState: GridSeriesState | null }>(
      SERIES_STATE_URL,
      apiKey,
      SERIES_STATE_QUERY,
      { id: seriesId },
    );
    return data.seriesState;
  } catch {
    const data = await gridQuery<{ seriesState: GridSeriesState | null }>(
      SERIES_STATE_URL,
      apiKey,
      SERIES_STATE_QUERY_FALLBACK,
      { id: seriesId },
    );
    return data.seriesState;
  }
}
