import { describe, expect, it } from "vitest";
import { parseSegments, segmentsPath } from "./path-filters";

const groups = { role: ["carry", "mid"], period: ["7d", "14d"] } as const;

describe("parseSegments", () => {
  it("reads each segment as a value of its group, in any order", () => {
    expect(parseSegments(groups, [])).toEqual({});
    expect(parseSegments(groups, ["mid", "7d"])).toEqual({
      role: "mid",
      period: "7d",
    });
    expect(parseSegments(groups, ["7d", "mid"])).toEqual({
      role: "mid",
      period: "7d",
    });
  });

  it("rejects an unknown value and two values of a group", () => {
    expect(parseSegments(groups, ["pro"])).toBeNull();
    expect(parseSegments(groups, ["mid", "carry"])).toBeNull();
  });
});

describe("segmentsPath", () => {
  it("writes the values in the order of the groups", () => {
    expect(segmentsPath("/dota2/meta", groups, {})).toBe("/dota2/meta");
    expect(segmentsPath("/dota2/meta", groups, { period: "7d", role: "mid" })).toBe(
      "/dota2/meta/mid/7d",
    );
  });
});
