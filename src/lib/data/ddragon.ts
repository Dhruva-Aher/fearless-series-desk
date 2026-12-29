/** Data Dragon 16.24.1 square portraits. Riot permits these assets for third-party products. */
export const DDRAGON_VERSION = "16.24.1";

const DDRAGON_KEYS: Record<string, string> = {
  aatrox: "Aatrox",
  renekton: "Renekton",
  ornn: "Ornn",
  ksante: "KSante",
  jayce: "Jayce",
  gnar: "Gnar",
  rumble: "Rumble",
  sejuani: "Sejuani",
  maokai: "Maokai",
  vi: "Vi",
  xinzhao: "XinZhao",
  nocturne: "Nocturne",
  zyra: "Zyra",
  skarner: "Skarner",
  azir: "Azir",
  ahri: "Ahri",
  orianna: "Orianna",
  sylas: "Sylas",
  akali: "Akali",
  tristana: "Tristana",
  viktor: "Viktor",
  jinx: "Jinx",
  kai_sa: "Kaisa",
  ezreal: "Ezreal",
  varus: "Varus",
  ziggs: "Ziggs",
  xayah: "Xayah",
  rakan: "Rakan",
  alistar: "Alistar",
  rell: "Rell",
  nautilus: "Nautilus",
  leona: "Leona",
  bard: "Bard",
  poppy: "Poppy",
  braum: "Braum",
  camille: "Camille",
  gwen: "Gwen",
  jax: "Jax",
  irelia: "Irelia",
  gragas: "Gragas",
  leesin: "LeeSin",
  viego: "Viego",
  kindred: "Kindred",
  graves: "Graves",
  nidalee: "Nidalee",
  leblanc: "Leblanc",
  zed: "Zed",
  ryze: "Ryze",
  taliyah: "Taliyah",
  annie: "Annie",
  caitlyn: "Caitlyn",
  jhin: "Jhin",
  aphelios: "Aphelios",
  samira: "Samira",
  zeri: "Zeri",
  lulu: "Lulu",
  thresh: "Thresh",
  janna: "Janna",
  renata_glasc: "Renata",
  karma: "Karma",
};

export function ddragonChampionKey(championId: string): string | null {
  return DDRAGON_KEYS[championId] ?? null;
}

export function ddragonPortraitUrl(championId: string): string | null {
  const key = ddragonChampionKey(championId);
  if (!key) return null;
  return `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img/champion/${key}.png`;
}

export const RIOT_LEGAL_BOILERPLATE =
  "Fearless Series Desk isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";
