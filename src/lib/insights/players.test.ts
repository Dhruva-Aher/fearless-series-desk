import { describe, expect, it } from "vitest";
import type { CompetitiveRole } from "@/lib/types";
import type { GridPlayerGameRecord, PlayerRoleSource } from "@/lib/grid/players";
import { buildPlayerIntelligence, buildPlayerProfiles, remainingObservedOptions, sharedObservedChampions } from "./players";

function record(input: Partial<GridPlayerGameRecord> & Pick<GridPlayerGameRecord, "playerId" | "playerName" | "championId" | "seriesId">): GridPlayerGameRecord {
  return {
    seriesId: input.seriesId,
    opponentId: input.opponentId ?? "fly",
    team: input.team ?? "c9",
    playerId: input.playerId,
    playerName: input.playerName,
    gameIndex: input.gameIndex ?? 1,
    patch: input.patch ?? "16.3",
    date: input.date ?? "2026-03-01",
    gameTimestamp: input.gameTimestamp ?? `${input.date ?? "2026-03-01"}T00:00:00Z`,
    championId: input.championId,
    laneMinions: input.laneMinions ?? null,
    neutralMonsters: input.neutralMonsters ?? null,
    visionScore: input.visionScore ?? null,
    role: input.role ?? null,
    roleSource: input.roleSource ?? "unknown",
    spentEntering: input.spentEntering ?? [],
    unavailableBeforePick: input.unavailableBeforePick ?? [],
  };
}

describe("player scouting aggregates", () => {
  it("reports observed champion counts, series and role-inference consistency", () => {
    const records = [
      record({ playerId: "grid-id-private", playerName: "PlayerOne", championId: "aatrox", seriesId: "s1", role: "top", roleSource: "champion-inferred" }),
      record({ playerId: "grid-id-private", playerName: "PlayerOne", championId: "aatrox", seriesId: "s1", gameIndex: 3, role: "top", roleSource: "champion-inferred", date: "2026-03-02" }),
      record({ playerId: "grid-id-private", playerName: "PlayerOne", championId: "jayce", seriesId: "s2", gameIndex: 3, role: "mid", roleSource: "champion-inferred", date: "2026-03-03" }),
      record({ playerId: "other-private-id", playerName: "OpponentOne", championId: "ahri", seriesId: "s3", team: "opponent" }),
    ];

    const profiles = buildPlayerProfiles(records, "c9");
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      name: "PlayerOne",
      games: 3,
      seriesCount: 2,
      currentRoster: true,
      primaryRole: "top" satisfies CompetitiveRole,
      roleSource: "champion-inferred" satisfies PlayerRoleSource,
      roleAgreement: { matches: 2, sampleSize: 3 },
      concentration: { topThreeGames: 3, sampleSize: 3 },
    });
    expect(profiles[0].champions[0]).toMatchObject({ championId: "aatrox", games: 2, seriesCount: 1, game1: 1, later: 1 });
    expect(JSON.stringify(profiles[0])).not.toContain("grid-id-private");
  });

  it("describes unavailable-primary replacement observations without causal wording", () => {
    const profiles = buildPlayerProfiles([
      record({ playerId: "p1", playerName: "PlayerOne", championId: "aatrox", seriesId: "s1" }),
      record({ playerId: "p1", playerName: "PlayerOne", championId: "aatrox", seriesId: "s2", gameIndex: 2, date: "2026-03-02" }),
      record({ playerId: "p1", playerName: "PlayerOne", championId: "jayce", seriesId: "s3", gameIndex: 3, date: "2026-03-03", spentEntering: ["aatrox"], unavailableBeforePick: ["aatrox"] }),
    ], "c9");

    expect(profiles[0].replacementWhenUnavailable).toEqual({
      primaryChampionId: "aatrox",
      opportunities: 1,
      replacements: [{ championId: "jayce", games: 1, seriesCount: 1 }],
    });
  });

  it("keeps role unknown when inferred labels are tied or absent", () => {
    const profiles = buildPlayerProfiles([
      record({ playerId: "p1", playerName: "PlayerOne", championId: "aatrox", seriesId: "s1", role: "top", roleSource: "champion-inferred" }),
      record({ playerId: "p1", playerName: "PlayerOne", championId: "jayce", seriesId: "s2", role: "mid", roleSource: "champion-inferred" }),
      record({ playerId: "p2", playerName: "UnknownRole", championId: "unknown", seriesId: "s1" }),
    ], "c9");

    expect(profiles.find((profile) => profile.name === "PlayerOne")?.primaryRole).toBeNull();
    expect(profiles.find((profile) => profile.name === "UnknownRole")?.primaryRole).toBeNull();
  });

  it("marks current roster membership from the latest timestamped game only", () => {
    const profiles = buildPlayerProfiles([
      record({ playerId: "old", playerName: "Older player", championId: "aatrox", seriesId: "s1", date: "2026-03-01", gameTimestamp: "2026-03-01T10:00:00Z" }),
      record({ playerId: "current", playerName: "Current player", championId: "jayce", seriesId: "s2", date: "2026-03-02", gameTimestamp: "2026-03-02T10:00:00Z" }),
    ], "c9");

    expect(profiles.find((profile) => profile.name === "Older player")?.currentRoster).toBe(false);
    expect(profiles.find((profile) => profile.name === "Current player")?.currentRoster).toBe(true);
  });

  it("scopes local intelligence by patch and does not serialize GRID player IDs", () => {
    const records = [
      record({ playerId: "private-player-id", playerName: "PlayerOne", championId: "aatrox", seriesId: "s1" }),
      record({ playerId: "private-opponent-id", playerName: "OpponentOne", championId: "ahri", seriesId: "s1", team: "opponent" }),
      record({ playerId: "private-player-id", playerName: "PlayerOne", championId: "jayce", seriesId: "s2", patch: "16.4", date: "2026-04-01" }),
    ];
    const intelligence = buildPlayerIntelligence(records, 2, "fly");
    const serialized = JSON.stringify(intelligence);

    expect(intelligence.byPatch.all.opponentGameRows).toBe(1);
    expect(intelligence.byPatch["16.3"].opponentPlayers[0]?.name).toBe("OpponentOne");
    expect(intelligence.byPatch["16.4"].c9Players[0]?.champions[0]?.championId).toBe("jayce");
    expect(intelligence.coverage).toMatchObject({ expectedPlayerGames: 20, matchedPlayerGames: 3 });
    expect(serialized).not.toContain("private-player-id");
    expect(serialized).not.toContain("private-opponent-id");
  });

  it("counts remaining observed champions without treating frequency as mastery", () => {
    const profiles = buildPlayerProfiles([
      record({ playerId: "a", playerName: "Alpha", championId: "ahri", seriesId: "s1", team: "opponent", role: "mid" }),
      record({ playerId: "a", playerName: "Alpha", championId: "viktor", seriesId: "s2", team: "opponent", role: "mid" }),
      record({ playerId: "b", playerName: "Beta", championId: "ahri", seriesId: "s1", team: "opponent", role: "mid" }),
    ], "opponent");
    const remaining = remainingObservedOptions(profiles, ["ahri"]);
    expect(remaining.find((row) => row.name === "Beta")?.remainingChampionIds).toEqual([]);
    expect(remaining.find((row) => row.name === "Alpha")?.remainingChampionIds).toEqual(["viktor"]);
    expect(sharedObservedChampions(profiles)).toEqual([{ championId: "ahri", playerNames: ["Alpha", "Beta"] }]);
  });
});