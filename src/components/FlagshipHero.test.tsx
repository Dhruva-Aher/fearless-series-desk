import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FlagshipHero } from "./FlagshipHero";

describe("opening experience", () => {
  const html = renderToStaticMarkup(<FlagshipHero onTry={() => {}} />).replace(/<[^>]+>/g, "|");

  it("states the consequence, the threats and that it is hypothetical", () => {
    expect(html).toContain("Your Game 1 pick could cost you Game 5.");
    expect(html).toContain("Gnar, Sylas, or Varus");
    expect(html).toContain("Hypothetical coaching exercise");
  });

  it("names the replacement properly before any opponent data has loaded", () => {
    expect(html).toContain("Pick Milio instead.");
    expect(html).not.toContain("milio|");
  });

  it("shows the solver's before and after counts", () => {
    expect(html).toMatch(/Tested opponent responses\|+17\|+17\|/);
    expect(html).toMatch(/Leave no legal Game 5 lineup\|+3\|+0\|/);
    expect(html).toMatch(/Survived\|+14\|+17\|/);
  });
});
