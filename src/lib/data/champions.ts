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
  // Added to close a capacity bug: a full Fearless BO5 needs ~50 unique
  // champions for picks alone (5 games x 5 C9 + 5 opponent). The original
  // 35-champion list made BO5 mathematically impossible to complete.
  { id: "camille", name: "Camille", roles: ["top"] },
  { id: "gwen", name: "Gwen", roles: ["top"] },
  { id: "jax", name: "Jax", roles: ["top", "jungle"] },
  { id: "irelia", name: "Irelia", roles: ["top", "mid"] },
  { id: "gragas", name: "Gragas", roles: ["top", "jungle", "mid"] },
  { id: "leesin", name: "Lee Sin", roles: ["jungle"] },
  { id: "viego", name: "Viego", roles: ["jungle"] },
  { id: "kindred", name: "Kindred", roles: ["jungle"] },
  { id: "graves", name: "Graves", roles: ["jungle"] },
  { id: "nidalee", name: "Nidalee", roles: ["jungle"] },
  { id: "leblanc", name: "LeBlanc", roles: ["mid"] },
  { id: "zed", name: "Zed", roles: ["mid"] },
  { id: "ryze", name: "Ryze", roles: ["mid"] },
  { id: "taliyah", name: "Taliyah", roles: ["mid", "jungle"] },
  { id: "annie", name: "Annie", roles: ["mid"] },
  { id: "caitlyn", name: "Caitlyn", roles: ["bot"] },
  { id: "jhin", name: "Jhin", roles: ["bot"] },
  { id: "aphelios", name: "Aphelios", roles: ["bot"] },
  { id: "samira", name: "Samira", roles: ["bot"] },
  { id: "zeri", name: "Zeri", roles: ["bot"] },
  { id: "lulu", name: "Lulu", roles: ["support"] },
  { id: "thresh", name: "Thresh", roles: ["support"] },
  { id: "janna", name: "Janna", roles: ["support"] },
  { id: "renata_glasc", name: "Renata Glasc", roles: ["support"] },
  { id: "karma", name: "Karma", roles: ["support", "mid"] },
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

/** Resolve a typed name or id. Unknown entries return null instead of a guessed id. */
export function resolveChampionId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (byId.has(trimmed) || displayNames.has(trimmed)) return trimmed;
  const resolved = championIdFromName(trimmed);
  if (byId.has(resolved) || displayNames.has(resolved)) return resolved;
  return null;
}

/**
 * Champion ids known only because they were registered from real GRID data
 * (not part of the curated demo roster, so they have no role tag).
 */
export function registeredOnlyChampionIds(): string[] {
  return Array.from(displayNames.keys()).filter((id) => !byId.has(id));
}

/**
 * Every champion id the app can act on: the curated demo roster plus every
 * champion name actually registered from real GRID data. Recommendations
 * (howToWin/winImpact/tendencies) are computed from real GRID drafts, so if
 * this function only returned the curated roster, the planner could show a
 * recommendation naming a champion nobody could actually select.
 */
export function allChampionIds(): string[] {
  return [...CHAMPIONS.map((c) => c.id), ...registeredOnlyChampionIds()];
}
