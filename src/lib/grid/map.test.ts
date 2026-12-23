import { describe, expect, it } from "vitest";
import { mapSeriesStateToDrafts } from "./map";

describe("GRID series mapper", () => {
  it("maps C9 vs FlyQuest draft actions into HistoricalDraft rows", () => {
    const drafts = mapSeriesStateToDrafts({
      id: "series-1",
      startedAt: "2025-10-12T18:00:00Z",
      teams: [
        { id: "c9", name: "Cloud9" },
        { id: "fly", name: "FlyQuest" },
      ],
      games: [
        {
          id: "g1",
          sequenceNumber: 1,
          titleVersion: { name: "15.22.1" },
          startedAt: "2025-10-12T18:10:00Z",
          teams: [
            { id: "c9", name: "Cloud9", side: "blue", won: true },
            { id: "fly", name: "FlyQuest", side: "red", won: false },
          ],
          draftActions: [
            {
              type: "ban",
              sequenceNumber: "1",
              drafter: { id: "c9" },
              draftable: { name: "Aatrox" },
            },
            {
              type: "ban",
              sequenceNumber: "2",
              drafter: { id: "fly" },
              draftable: { name: "K'Sante" },
            },
            {
              type: "pick",
              sequenceNumber: "3",
              drafter: { id: "c9" },
              draftable: { name: "Sejuani" },
            },
            {
              type: "pick",
              sequenceNumber: "4",
              drafter: { id: "fly" },
              draftable: { name: "Xin Zhao" },
            },
          ],
        },
      ],
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.opponentId).toBe("fly");
    expect(drafts[0]?.ourBans).toEqual(["aatrox"]);
    expect(drafts[0]?.opponentBans).toEqual(["ksante"]);
    expect(drafts[0]?.ourPicks).toEqual(["sejuani"]);
    expect(drafts[0]?.opponentPicks).toEqual(["xinzhao"]);
    expect(drafts[0]?.side).toBe("blue");
    expect(drafts[0]?.result).toBe("win");
    expect(drafts[0]?.patch).toBe("15.22");
  });

  it("maps official Cloud9 Kia and Team Liquid Alienware names", () => {
    const drafts = mapSeriesStateToDrafts({
      id: "series-tl",
      startedAt: "2025-03-01T18:00:00Z",
      valid: true,
      teams: [
        { id: "c9", name: "Cloud9 Kia" },
        { id: "tl", name: "Team Liquid Alienware" },
      ],
      games: [
        {
          id: "g1",
          sequenceNumber: 1,
          titleVersion: { name: "15.4" },
          startedAt: "2025-03-01T18:10:00Z",
          teams: [
            { id: "c9", name: "Cloud9 Kia", side: "red", won: false },
            { id: "tl", name: "Team Liquid Alienware", side: "blue", won: true },
          ],
          draftActions: [
            {
              type: "ban",
              sequenceNumber: "1",
              drafter: { id: "tl" },
              draftable: { name: "Aurora" },
            },
            {
              type: "pick",
              sequenceNumber: "2",
              drafter: { id: "c9" },
              draftable: { name: "Ambessa" },
            },
          ],
        },
      ],
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.opponentId).toBe("tl");
    expect(drafts[0]?.opponentBans).toEqual(["aurora"]);
    expect(drafts[0]?.ourPicks).toEqual(["ambessa"]);
    expect(drafts[0]?.side).toBe("red");
    expect(drafts[0]?.result).toBe("loss");
  });
});
