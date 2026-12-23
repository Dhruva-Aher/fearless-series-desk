import type { PlayerPoolEntry } from "@/lib/types";

/**
 * Illustrative C9 role-pool tags for demo. Not a live roster claim.
 * Depth: main = regularly played, pocket = situational, absent = none.
 */
export const C9_POOL: PlayerPoolEntry[] = [
  {
    player: "Top",
    role: "top",
    champions: {
      aatrox: "main",
      renekton: "main",
      ornn: "main",
      ksante: "main",
      jayce: "pocket",
      gnar: "pocket",
      rumble: "pocket",
    },
  },
  {
    player: "Jungle",
    role: "jungle",
    champions: {
      sejuani: "main",
      maokai: "main",
      vi: "main",
      xinzhao: "main",
      nocturne: "pocket",
      skarner: "pocket",
      zyra: "pocket",
      sylas: "pocket",
    },
  },
  {
    player: "Mid",
    role: "mid",
    champions: {
      azir: "main",
      ahri: "main",
      orianna: "main",
      akali: "main",
      sylas: "main",
      viktor: "pocket",
      tristana: "pocket",
      jayce: "pocket",
    },
  },
  {
    player: "Bot",
    role: "bot",
    champions: {
      jinx: "main",
      kai_sa: "main",
      ezreal: "main",
      varus: "main",
      xayah: "main",
      ziggs: "pocket",
      tristana: "pocket",
    },
  },
  {
    player: "Support",
    role: "support",
    champions: {
      rakan: "main",
      alistar: "main",
      rell: "main",
      nautilus: "main",
      leona: "main",
      braum: "pocket",
      bard: "pocket",
      poppy: "pocket",
      maokai: "pocket",
    },
  },
];

export type PoolStressLevel = "main" | "pocket" | "none" | "unknown";

export function poolDepthForChampion(championId: string): {
  level: PoolStressLevel;
  owners: Array<{ player: string; role: string; depth: PoolStressLevel }>;
} {
  const owners: Array<{ player: string; role: string; depth: PoolStressLevel }> =
    [];
  for (const entry of C9_POOL) {
    const depth = entry.champions[championId];
    if (depth) {
      owners.push({ player: entry.player, role: entry.role, depth });
    }
  }
  if (owners.length === 0) return { level: "none", owners };
  if (owners.some((o) => o.depth === "main")) return { level: "main", owners };
  if (owners.some((o) => o.depth === "pocket"))
    return { level: "pocket", owners };
  return { level: "none", owners };
}
