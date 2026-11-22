import { describe, expect, it } from "vitest";
import { filterHref, legacyFilters, parseFilters } from "./filters";

describe("parseFilters", () => {
  it("starts with the public Immortal matches of every hero", () => {
    expect(parseFilters()).toEqual({
      source: "public",
      bracket: "immortal",
      minMatches: 1,
      role: undefined,
      period: "1d",
    });
  });

  it("reads the role and the period of the path, in any order", () => {
    expect(parseFilters(["mid", "7d"])).toMatchObject({ role: 2, period: "7d" });
    expect(parseFilters(["14d", "hard-support"])).toMatchObject({
      role: 5,
      period: "14d",
    });
    expect(parseFilters(["14d"])).toMatchObject({ role: undefined, period: "14d" });
  });

  it("rejects an unknown segment or two of a kind (404)", () => {
    expect(parseFilters(["pro"])).toBeNull();
    expect(parseFilters(["30d"])).toBeNull();
    // the latest day is the default: never in the path
    expect(parseFilters(["1d"])).toBeNull();
    expect(parseFilters(["mid", "carry"])).toBeNull();
  });
});

describe("legacyFilters", () => {
  it("reads the query of the older links, to redirect them", () => {
    expect(legacyFilters({ role: "2", period: "7d" })).toMatchObject({
      role: 2,
      period: "7d",
    });
    // "all" and invalid values: the defaults
    expect(legacyFilters({ role: "all", period: "30d" })).toMatchObject({
      role: undefined,
      period: "1d",
    });
    expect(legacyFilters({ role: ["4", "2"] })?.role).toBe(4);
  });

  it("is null without the older parameters", () => {
    expect(legacyFilters({})).toBeNull();
    expect(legacyFilters({ name: "x" })).toBeNull();
  });
});

describe("filterHref", () => {
  const defaults = parseFilters()!;

  it("leaves the defaults out of the path", () => {
    expect(filterHref("/dota2/meta", defaults, {})).toBe("/dota2/meta");
  });

  it("writes the role, then the period", () => {
    expect(filterHref("/dota2/meta", defaults, { period: "7d", role: 2 })).toBe(
      "/dota2/meta/mid/7d",
    );
    expect(filterHref("/dota2/heroes/axe", defaults, { role: 1 })).toBe(
      "/dota2/heroes/axe/carry",
    );
    expect(filterHref("/dota2/meta", defaults, { period: "1d" })).toBe(
      "/dota2/meta",
    );
  });

  it("removes a filter set to empty", () => {
    const filters = parseFilters(["mid"])!;
    expect(filterHref("/dota2/meta", filters, { role: undefined })).toBe(
      "/dota2/meta",
    );
  });

  it("keeps the role and the period in the link to a hero", () => {
    expect(
      filterHref("/dota2/heroes/axe", parseFilters(["support", "7d"])!, {}),
    ).toBe("/dota2/heroes/axe/support/7d");
  });

  it("gives only the segments with an empty path (links to other heroes)", () => {
    expect(filterHref("", { ...defaults, period: "14d" }, {})).toBe("/14d");
    expect(filterHref("", defaults, {})).toBe("");
  });
});
