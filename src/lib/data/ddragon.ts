import { DDRAGON_ASSET_KEYS } from "./ddragon-keys";

/** Data Dragon 16.24.1 square portraits. Riot permits these assets for third-party products. */
export const DDRAGON_VERSION = "16.24.1";

const ALIASES: Record<string, string> = {
  kai_sa: "Kaisa",
  renata_glasc: "Renata",
  wukong: "MonkeyKing",
  monkeyking: "MonkeyKing",
};

export function ddragonChampionKey(championId: string): string | null {
  if (!championId) return null;
  return ALIASES[championId]
    ?? DDRAGON_ASSET_KEYS[championId]
    ?? DDRAGON_ASSET_KEYS[championId.toLowerCase()]
    ?? null;
}

export function ddragonPortraitUrl(championId: string): string | null {
  const key = ddragonChampionKey(championId);
  if (!key) return null;
  return `/ddragon/${DDRAGON_VERSION}/img/champion/${key}.png`;
}

export function ddragonCdnPortraitUrl(championId: string): string | null {
  const key = ddragonChampionKey(championId);
  if (!key) return null;
  return `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${key}.png`;
}

export const RIOT_LEGAL_BOILERPLATE =
  "Fearless Series Desk isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";
