import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";

describe("csv parser", () => {
  it("reads quoted commas and escaped quotes", () => {
    const rows = parseCsv('id,teams\n1,"Cloud9 Kia vs LYON"\n2,"a ""quoted"" name"\n');
    expect(rows).toEqual([
      { id: "1", teams: "Cloud9 Kia vs LYON" },
      { id: "2", teams: 'a "quoted" name' },
    ]);
  });
});
