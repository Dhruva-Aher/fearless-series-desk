import { describe, expect, it } from "vitest";
import { CHAMPIONS } from "./champions";
import { ddragonChampionKey, ddragonPortraitUrl, DDRAGON_VERSION } from "./ddragon";

describe("Data Dragon portrait keys", () => {
  it("maps every curated champion to a portrait URL", () => {
    for (const champion of CHAMPIONS) {
      expect(ddragonChampionKey(champion.id)).toBeTruthy();
      expect(ddragonPortraitUrl(champion.id)).toBe(
        `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${ddragonChampionKey(champion.id)}.png`,
      );
    }
  });
});
