/** Re-apply the current public suppression rules to the committed aggregate snapshot. No GRID files needed. */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { toPublicRecommendationDataset, type ScoutSnapshot } from "../src/lib/data/scout-snapshot";

const file = path.resolve(process.cwd(), "src/lib/data/scout-snapshot.json");
const raw = readFileSync(file, "utf8");
const snapshot = JSON.parse(raw) as ScoutSnapshot;
if (snapshot.recommendationDataset) {
  snapshot.recommendationDataset = toPublicRecommendationDataset(snapshot.recommendationDataset);
}
const indent = raw.startsWith("{\n") ? 2 : undefined;
writeFileSync(file, `${JSON.stringify(snapshot, null, indent)}${raw.endsWith("\n") ? "\n" : ""}`);
