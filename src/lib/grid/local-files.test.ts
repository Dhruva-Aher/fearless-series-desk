import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { zstdCompressSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { fetchScoutPayload } from "@/lib/data/grid-connector";
import {
  loadLocalGridDrafts,
  loadLocalGridData,
  loadLocalGridPlayerData,
  resetLocalGridCache,
  resolveStlDataDir,
} from "./local-files";

function writeZst(filePath: string, contents: string) {
  writeFileSync(filePath, zstdCompressSync(Buffer.from(contents, "utf8")));
}

function seriesFeed(options: {
  id: string;
  c9Name: string;
  opponentName: string;
  valid?: boolean;
}): string {
  const state = {
    id: options.id,
    startedAt: "2025-02-03T00:08:00.000Z",
    valid: options.valid ?? true,
    format: "best-of-3",
    teams: [
      { id: "c9", name: options.c9Name },
      { id: "opp", name: options.opponentName },
    ],
    games: [
      {
        id: "g1",
        sequenceNumber: 1,
        startedAt: "2025-02-03T00:15:55.540Z",
        titleVersion: { name: "15.2" },
        teams: [
          {
            id: "c9",
            name: options.c9Name,
            side: "blue",
            won: true,
            players: [{
              id: "p-c9",
              name: "Player C9",
              participationStatus: "active",
              character: { name: "Zeri" },
              unitKills: [{ unitName: "minion", count: 100 }],
              visionScore: 20,
            }],
          },
          {
            id: "opp",
            name: options.opponentName,
            side: "red",
            won: false,
            players: [{
              id: "p-opp",
              name: "Player Opp",
              participationStatus: "active",
              character: { name: "Ambessa" },
              unitKills: [{ unitName: "minion", count: 105 }],
              visionScore: 18,
            }],
          },
        ],
        draftActions: [
          {
            type: "ban",
            sequenceNumber: 1,
            drafter: { id: "c9", type: "team" },
            draftable: { name: "Aurora", type: "character" },
          },
          {
            type: "pick",
            sequenceNumber: 2,
            drafter: { id: "opp", type: "team" },
            draftable: { name: "Ambessa", type: "character" },
          },
        ],
      },
    ],
  };

  return [
    JSON.stringify({
      events: [{ type: "grid-started-feed" }],
    }),
    JSON.stringify({
      events: [
        {
          type: "game-started-game",
          includesFullState: true,
          seriesState: { ...state, games: [] },
        },
      ],
    }),
    JSON.stringify({
      events: [
        {
          type: "game-ended-game",
          includesFullState: true,
          seriesState: state,
        },
      ],
    }),
    JSON.stringify({
      events: [{ type: "grid-ended-feed" }],
    }),
  ].join("\n");
}

function writeFixture(dir: string) {
  mkdirSync(path.join(dir, "lol"), { recursive: true });
  mkdirSync(path.join(dir, "meta"), { recursive: true });
  writeFileSync(
    path.join(dir, "lol", "series.csv"),
    [
      "series_id,event,stage,scheduled_start,teams,file",
      "100,Test,Finals,2025-02-03T00:00:00Z,Cloud9 Kia vs FlyQuest,lol/events_100_grid.jsonl.zst",
      "101,Test,Finals,2025-02-04T00:00:00Z,LYON vs Cloud9 Kia,lol/events_101_grid.jsonl.zst",
      "102,Test,Finals,2025-02-05T00:00:00Z,Cloud9 Kia vs Dignitas,lol/events_102_grid.jsonl.zst",
    ].join("\n"),
  );
  writeFileSync(
    path.join(dir, "meta", "games.csv"),
    [
      "title,series_id,game_id,game_number,map,patch,started_at,finished,winner_team_id,team1_id,team1_name,team1_side,team1_score,team2_id,team2_name,team2_side,team2_score,session,session_valid",
      "lol,100,g1,1,Summoner's Rift,15.2,2025-02-03T00:15:55.540Z,True,c9,c9,Cloud9 Kia,blue,1,opp,FlyQuest,red,0,1,True",
      "lol,101,g1,1,Summoner's Rift,15.2,2025-02-04T00:15:55.540Z,True,c9,opp,LYON,red,0,c9,Cloud9 Kia,blue,1,1,True",
      "lol,102,g1,1,Summoner's Rift,15.2,2025-02-05T00:15:55.540Z,True,c9,c9,Cloud9 Kia,blue,1,opp,Dignitas,red,0,1,False",
    ].join("\n"),
  );
  writeFileSync(
    path.join(dir, "meta", "characters.csv"),
    "title,character_id,name,games_played\nlol,1,Aurora,1\nlol,2,Ambessa,1\n",
  );
  writeFileSync(
    path.join(dir, "meta", "rosters.csv"),
    [
      "title,series_id,game_id,game_number,team_id,team_name,side,player_id,player_name,character_id,character_name,participation_status,session",
      "lol,100,g1,1,c9,Cloud9 Kia,blue,p-c9,Player C9,3,Zeri,active,1",
      "lol,100,g1,1,opp,FlyQuest,red,p-opp,Player Opp,2,Ambessa,active,1",
    ].join("\n"),
  );
  writeZst(
    path.join(dir, "lol", "events_100_grid.jsonl.zst"),
    seriesFeed({ id: "100", c9Name: "Cloud9 Kia", opponentName: "FlyQuest" }),
  );
  writeZst(
    path.join(dir, "lol", "events_101_grid.jsonl.zst"),
    seriesFeed({ id: "101", c9Name: "Cloud9 Kia", opponentName: "LYON" }),
  );
  writeZst(
    path.join(dir, "lol", "events_102_grid.jsonl.zst"),
    seriesFeed({
      id: "102",
      c9Name: "Cloud9 Kia",
      opponentName: "Dignitas",
      valid: false,
    }),
  );
}

const previousDataDir = process.env.STL_DATA_DIR;
const previousKey = process.env.GRID_API_KEY;

afterEach(() => {
  resetLocalGridCache();
  if (previousDataDir === undefined) delete process.env.STL_DATA_DIR;
  else process.env.STL_DATA_DIR = previousDataDir;
  if (previousKey === undefined) delete process.env.GRID_API_KEY;
  else process.env.GRID_API_KEY = previousKey;
});

describe("local GRID files", () => {
  it("maps C9 drafts from compressed event files and skips invalid sessions", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "stl-grid-"));
    writeFixture(dir);
    process.env.STL_DATA_DIR = dir;
    delete process.env.GRID_API_KEY;
    resetLocalGridCache();

    expect(resolveStlDataDir()).toBe(dir);

    const fly = await loadLocalGridDrafts("fly");
    expect(fly?.drafts).toHaveLength(1);
    expect(fly?.drafts[0]?.opponentPicks).toEqual(["ambessa"]);
    expect(fly?.drafts[0]?.ourBans).toEqual(["aurora"]);
    expect(fly?.championNames.aurora).toBe("Aurora");

    const flyData = await loadLocalGridData("fly");
    expect(flyData?.playerGames).toHaveLength(2);
    expect(flyData?.playerGames.map((row) => row.playerName).sort()).toEqual(["Player C9", "Player Opp"]);
    expect(flyData?.playerGames.every((row) => row.championId.length > 0)).toBe(true);
    const localPlayerData = await loadLocalGridPlayerData();
    expect(localPlayerData).toMatchObject({ totalGames: 2 });
    expect(localPlayerData?.playerGames).toHaveLength(2);

    const lyon = await loadLocalGridDrafts("lyon");
    expect(lyon?.drafts).toHaveLength(1);
    expect(lyon?.drafts[0]?.opponentId).toBe("lyon");

    const dig = await loadLocalGridDrafts("dig");
    expect(dig?.drafts).toHaveLength(0);
  });

  it("prefers local GRID files over seeded drafts in the connector", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "stl-grid-"));
    writeFixture(dir);
    process.env.STL_DATA_DIR = dir;
    delete process.env.GRID_API_KEY;
    resetLocalGridCache();

    const payload = await fetchScoutPayload("fly");
    expect(payload.source).toBe("grid-files");
    expect(payload.drafts).toHaveLength(1);
    expect(payload.provenance).toContain("Official GRID event files");
  });

  it("falls back to seed drafts when the data folder is missing", async () => {
    process.env.STL_DATA_DIR = path.join(tmpdir(), "missing-stl-grid-dir");
    delete process.env.GRID_API_KEY;
    resetLocalGridCache();

    const payload = await fetchScoutPayload("fly");
    expect(payload.source).toBe("seed");
    expect(payload.drafts.length).toBeGreaterThan(1);
  });
});
