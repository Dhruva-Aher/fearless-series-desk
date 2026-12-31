/**
 * write                         regenerate the participant handouts
 * key                           print the answer key (do not show participants)
 * lineup A Gnar Sejuani ...     score a Game 5 lineup
 * swap A 1 Karma Milio          score an earlier-game swap
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { championName } from "../src/lib/data/champions";
import { breakingBans, checkLineup, checkSwap, handout, studyScenario, type ScenarioId } from "../src/lib/validation/study";

const args = process.argv.slice(2).filter((a) => a !== "--");
const [command, scenario, ...rest] = args;
const id = scenario as ScenarioId;

if (command === "write") {
  for (const each of ["A", "B"] as const) {
    writeFileSync(path.resolve(process.cwd(), `docs/validation/CHALLENGE_${each}.md`), handout(each));
  }
} else if (command === "key") {
  for (const each of ["A", "B"] as const) {
    const { state, pools } = studyScenario(each);
    console.log(`${each}: breaking bans = ${breakingBans(state, pools).map(championName).join(", ")}`);
  }
} else if (command === "lineup" && (id === "A" || id === "B")) {
  console.log(checkLineup(id, rest));
} else if (command === "swap" && (id === "A" || id === "B")) {
  console.log(checkSwap(id, Number(rest[0]), rest[1] ?? "", rest[2] ?? ""));
} else {
  console.log("Usage: write | key | lineup <A|B> <5 champions> | swap <A|B> <game> <out> <in>");
  process.exitCode = 1;
}
