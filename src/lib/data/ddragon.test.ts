import { describe, expect, it } from "vitest";
import { CHAMPIONS } from "./champions";
import snapshot from "./scout-snapshot.json";
import { ddragonChampionKey, ddragonPortraitUrl, DDRAGON_VERSION } from "./ddragon";

describe("Data Dragon portrait keys", () => {
  it("maps every curated champion to a local portrait URL", () => {
    for (const champion of CHAMPIONS) {
      expect(ddragonChampionKey(champion.id)).toBeTruthy();
      expect(ddragonPortraitUrl(champion.id)).toBe(
        `/ddragon/${DDRAGON_VERSION}/img/champion/${ddragonChampionKey(champion.id)}.png`,
      );
    }
  });

  it("maps snapshot champion ids, including nontrivial Data Dragon names", () => {
    const names = (snapshot as { championNames: Record<string, string> }).championNames;
    const missing = Object.keys(names).filter((id) => !ddragonChampionKey(id));
    expect(missing).toEqual([]);
    expect(ddragonChampionKey("wukong")).toBe("MonkeyKing");
    expect(ddragonChampionKey("chogath")).toBe("Chogath");
    expect(ddragonChampionKey("kaisa")).toBe("Kaisa");
    expect(ddragonChampionKey("kai_sa")).toBe("Kaisa");
    expect(ddragonChampionKey("leesin")).toBe("LeeSin");
    expect(ddragonChampionKey("missfortune")).toBe("MissFortune");
    expect(ddragonChampionKey("jarvaniv")).toBe("JarvanIV");
    expect(ddragonChampionKey("reksai")).toBe("RekSai");
    expect(ddragonChampionKey("belveth")).toBe("Belveth");
    expect(ddragonChampionKey("renata")).toBe("Renata");
    expect(ddragonChampionKey("nunu")).toBe("Nunu");
  });
});
