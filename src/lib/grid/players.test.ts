import { describe, expect, it } from "vitest";
import { extractPlayerGames, type GridRosterEntry } from "./players";
import type { GridSeriesState } from "./map";

function player(
  id: string,
  name: string,
  championName: string,
  minions: number,
  neutral: number,
  vision: number,
) {
  return {
    id,
    name,
    participationStatus: "active",
    character: { id: championName.toLowerCase(), name: championName },
    unitKills: [
      { unitName: "minion", count: minions },
      { unitName: "neutralMinion", count: neutral },
    ],
    visionScore: vision,
  };
}

const c9Players = [
  player("p-top", "top-handle", "Aatrox", 210, 0, 18),
  player("p-jungle", "jungle-handle", "Sejuani", 24, 82, 30),
  player("p-mid", "mid-handle", "Azir", 220, 0, 17),
  player("p-bot", "bot-handle", "Jinx", 205, 0, 16),
  player("p-support", "support-handle", "Rakan", 22, 1, 48),
];

const opponentPlayers = [
  player("o-top", "opp-top", "Ornn", 190, 0, 16),
  player("o-jungle", "opp-jungle", "Vi", 20, 72, 26),
  player("o-mid", "opp-mid", "Ahri", 205, 0, 18),
  player("o-bot", "opp-bot", "Xayah", 200, 0, 15),
  player("o-support", "opp-support", "Bard", 18, 0, 42),
];

function rosterRows(players = c9Players): GridRosterEntry[] {
  return [...players, ...opponentPlayers].map((current, index) => ({
    title: "lol",
    series_id: "series-1",
    game_id: "game-1",
    game_number: "1",
    team_id: index < 5 ? "c9" : "fly",
    team_name: index < 5 ? "Cloud9" : "FlyQuest",
    side: index < 5 ? "blue" : "red",
    player_id: current.id,
    player_name: current.name,
    character_id: current.character.id,
    character_name: current.character.name,
    participation_status: "active",
    session: "session-1",
  }));
}

function seriesFixture(players = c9Players): GridSeriesState {
  return {
    id: "series-1",
    startedAt: "2026-03-01T00:00:00Z",
    teams: [
      { id: "c9", name: "Cloud9" },
      { id: "fly", name: "FlyQuest" },
    ],
    games: [
      {
        id: "game-1",
        sequenceNumber: 1,
        titleVersion: { name: "Patch 16.3" },
        startedAt: "2026-03-01T00:00:00Z",
        draftActions: [
          { type: "ban", sequenceNumber: 1, drafter: { id: "fly" }, draftable: { name: "Taliyah" } },
          { type: "pick", sequenceNumber: 2, drafter: { id: "c9" }, draftable: { name: "Aatrox" } },
          { type: "ban", sequenceNumber: 3, drafter: { id: "c9" }, draftable: { name: "Xayah" } },
        ],
        teams: [
          { id: "fly", name: "FlyQuest", side: "red", players: opponentPlayers },
          { id: "c9", name: "Cloud9", side: "blue", players },
        ],
      },
    ],
  };
}

describe("GRID player-game extraction", () => {
  it("joins stable roster identities to full-state champion and stat records", () => {
    const records = extractPlayerGames(seriesFixture(), "c9", "fly", rosterRows());

    expect(records).toHaveLength(10);
    const top = records.find((record) => record.playerName === "top-handle");
    expect(top).toMatchObject({
      opponentId: "fly",
      team: "c9",
      championId: "aatrox",
      gameIndex: 1,
      patch: "16.3",
      date: "2026-03-01",
      laneMinions: 210,
      neutralMonsters: 0,
      visionScore: 18,
      role: "top",
      roleSource: "champion-inferred",
    });
    expect(top?.unavailableBeforePick).toContain("taliyah");
    expect(top?.unavailableBeforePick).not.toContain("xayah");
  });

  it("labels jungle and support only when box-score evidence clears the margins", () => {
    const records = extractPlayerGames(seriesFixture(), "c9", "fly", rosterRows());
    const jungle = records.find((record) => record.playerName === "jungle-handle");
    const support = records.find((record) => record.playerName === "support-handle");

    expect(jungle).toMatchObject({ role: "jungle", roleSource: "box-score" });
    expect(support).toMatchObject({ role: "support", roleSource: "box-score" });

    const ambiguous = c9Players.map((current) => ({
      ...current,
      unitKills: [
        { unitName: "minion", count: 100 },
        { unitName: "neutralMinion", count: 10 },
      ],
      visionScore: 20,
    }));
    const uncertain = extractPlayerGames(seriesFixture(ambiguous), "c9", "fly", rosterRows());
    expect(uncertain.filter((record) => record.team === "c9" && record.roleSource === "box-score")).toHaveLength(0);
  });

  it("does not infer roles from player-array order when champion metadata is ambiguous", () => {
    const ambiguous = [
      player("a", "one", "Akali", 200, 0, 14),
      player("b", "two", "Jayce", 210, 0, 15),
      player("c", "three", "Tristana", 205, 0, 13),
      player("d", "four", "Sejuani", 20, 60, 25),
      player("e", "five", "Rakan", 18, 0, 45),
    ];
    const records = extractPlayerGames(seriesFixture(ambiguous), "c9", "fly", rosterRows(ambiguous));
    const reversed = [...ambiguous].reverse();
    const reversedRecords = extractPlayerGames(
      seriesFixture(reversed),
      "c9",
      "fly",
      rosterRows(reversed),
    );

    expect(records.find((record) => record.playerName === "one")?.role).toBeNull();
    expect(records.find((record) => record.playerName === "two")?.role).toBeNull();
    expect(records.find((record) => record.playerName === "three")?.role).toBe("bot");
    expect(
      Object.fromEntries(records.filter((record) => record.team === "c9").map(({ playerName, role }) => [playerName, role])),
    ).toEqual(
      Object.fromEntries(reversedRecords.filter((record) => record.team === "c9").map(({ playerName, role }) => [playerName, role])),
    );
  });

  it("omits roster entries that do not match an active feed player", () => {
    const roster = rosterRows().filter((entry) => entry.player_id !== "p-top");
    const records = extractPlayerGames(seriesFixture(), "c9", "fly", roster);

    expect(records.some((record) => record.playerName === "top-handle")).toBe(false);
    expect(records).toHaveLength(9);
  });
});