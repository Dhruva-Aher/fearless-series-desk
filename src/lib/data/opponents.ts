import type { OpponentProfile } from "@/lib/types";

export const OPPONENTS: OpponentProfile[] = [
  {
    id: "fly",
    name: "FlyQuest",
    shortName: "FLY",
    region: "LCS",
  },
  {
    id: "tl",
    name: "Team Liquid",
    shortName: "TL",
    region: "LCS",
  },
  {
    id: "lyon",
    name: "LYON",
    shortName: "LYON",
    region: "LCS",
  },
  {
    id: "sr",
    name: "Shopify Rebellion",
    shortName: "SR",
    region: "LCS",
  },
  {
    id: "dsg",
    name: "Disguised",
    shortName: "DSG",
    region: "LCS",
  },
  {
    id: "dig",
    name: "Dignitas",
    shortName: "DIG",
    region: "LCS",
  },
  {
    id: "t100",
    name: "100 Thieves",
    shortName: "100",
    region: "LCS",
  },
  {
    id: "sen",
    name: "Sentinels",
    shortName: "SEN",
    region: "LCS",
  },
  {
    id: "loud",
    name: "LOUD",
    shortName: "LOUD",
    region: "CBLOL",
  },
];

export function getOpponent(id: string): OpponentProfile | undefined {
  return OPPONENTS.find((o) => o.id === id);
}
