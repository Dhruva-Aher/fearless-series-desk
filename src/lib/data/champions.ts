import type { ChampionRef } from "@/lib/types";

/** Curated champion set for demo (not full Riot catalog). Original presentation only. */
export const CHAMPIONS: ChampionRef[] = [
  { id: "aatrox", name: "Aatrox", roles: ["top"] },
  { id: "renekton", name: "Renekton", roles: ["top"] },
  { id: "ornn", name: "Ornn", roles: ["top"] },
  { id: "ksante", name: "K'Sante", roles: ["top"] },
  { id: "jayce", name: "Jayce", roles: ["top", "mid"] },
  { id: "gnar", name: "Gnar", roles: ["top"] },
  { id: "rumble", name: "Rumble", roles: ["top", "mid"] },
  { id: "sejuani", name: "Sejuani", roles: ["jungle"] },
  { id: "maokai", name: "Maokai", roles: ["jungle", "support"] },
  { id: "vi", name: "Vi", roles: ["jungle"] },
  { id: "xinzhao", name: "Xin Zhao", roles: ["jungle"] },
  { id: "nocturne", name: "Nocturne", roles: ["jungle"] },
  { id: "zyra", name: "Zyra", roles: ["jungle", "support"] },
  { id: "skarner", name: "Skarner", roles: ["jungle"] },
  { id: "azir", name: "Azir", roles: ["mid"] },
  { id: "ahri", name: "Ahri", roles: ["mid"] },
  { id: "orianna", name: "Orianna", roles: ["mid"] },
  { id: "sylas", name: "Sylas", roles: ["mid", "jungle"] },
  { id: "akali", name: "Akali", roles: ["mid", "top"] },
  { id: "tristana", name: "Tristana", roles: ["mid", "bot"] },
  { id: "viktor", name: "Viktor", roles: ["mid"] },
  { id: "jinx", name: "Jinx", roles: ["bot"] },
  { id: "kai_sa", name: "Kai'Sa", roles: ["bot"] },
  { id: "ezreal", name: "Ezreal", roles: ["bot"] },
  { id: "varus", name: "Varus", roles: ["bot", "mid"] },
  { id: "ziggs", name: "Ziggs", roles: ["bot", "mid"] },
  { id: "xayah", name: "Xayah", roles: ["bot"] },
  { id: "rakan", name: "Rakan", roles: ["support"] },
  { id: "alistar", name: "Alistar", roles: ["support"] },
  { id: "rell", name: "Rell", roles: ["support"] },
  { id: "nautilus", name: "Nautilus", roles: ["support"] },
  { id: "leona", name: "Leona", roles: ["support"] },
  { id: "bard", name: "Bard", roles: ["support"] },
  { id: "poppy", name: "Poppy", roles: ["support", "top", "jungle"] },
  { id: "braum", name: "Braum", roles: ["support"] },
];

const byId = new Map(CHAMPIONS.map((c) => [c.id, c]));
const byName = new Map(CHAMPIONS.map((c) => [normalizeChampName(c.name), c.id]));
const displayNames = new Map(CHAMPIONS.map((c) => [c.id, c.name]));

export function normalizeChampName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function registerChampionName(id: string, name: string): void {
  if (!id || !name) return;
  if (!displayNames.has(id)) displayNames.set(id, name);
}

export function registerChampionNames(names: Record<string, string>): void {
  for (const [id, name] of Object.entries(names)) {
    registerChampionName(id, name);
  }
}

export function championDisplayNames(): Record<string, string> {
  return Object.fromEntries(displayNames);
}

export function championName(id: string): string {
  return displayNames.get(id) ?? byId.get(id)?.name ?? id;
}

export function championIdFromName(name: string): string {
  const key = normalizeChampName(name);
  return byName.get(key) ?? key;
}

export function allChampionIds(): string[] {
  return CHAMPIONS.map((c) => c.id);
}
