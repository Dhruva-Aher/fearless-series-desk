/** A stat drawn from fewer drafts than this is not shown. */
export const MIN_SAMPLE = 3;
/** A stat drawn from fewer drafts than this is labelled low confidence. */
export const SOLID_SAMPLE = 5;
/** Something that happened once is not a pattern. */
export const MIN_COUNT = 2;
/** Something that happened only twice is labelled low confidence. */
export const SOLID_COUNT = 3;

export type Confidence = "solid" | "low" | "hidden";

export function confidenceFor(count: number, sampleSize: number): Confidence {
  if (sampleSize < MIN_SAMPLE || count < MIN_COUNT) return "hidden";
  return sampleSize < SOLID_SAMPLE || count < SOLID_COUNT ? "low" : "solid";
}
