import { describe, expect, it } from "vitest";
import { filterHref, parseFilters } from "./filters";

describe("parseFilters", () => {
  it("starts with the public Immortal matches of every hero", () => {
    expect(parseFilters({})).toEqual({
      source: "public",
      bracket: "immortal",
      minMatches: 1,
      role: undefined,
      period: "1d",
    });
  });

  it("reads the period of the data by role, the latest day by default", () => {
    expect(parseFilters({ period: "14d" }).period).toBe("14d");
    expect(parseFilters({ period: "30d" }).period).toBe("1d");
  });

  it("reads the role, and keeps Immortal whatever the older links say", () => {
    expect(parseFilters({ bracket: "divine", role: "3" })).toMatchObject({
      bracket: "immortal",
      role: 3,
    });
    expect(parseFilters({ bracket: "all" }).bracket).toBe("immortal");
  });

  it("ignores the removed filters and invalid values", () => {
    expect(
      parseFilters({ source: "pro", min: "100", bracket: "ancient", role: "6" }),
    ).toEqual(parseFilters({}));
  });

  it("reads all roles, from older links, as the default role", () => {
    expect(parseFilters({ role: "all" }).role).toBeUndefined();
  });

  it("uses the first value of a repeated parameter", () => {
    expect(parseFilters({ role: ["2", "4"] }).role).toBe(2);
  });
});

describe("filterHref", () => {
  const defaults = parseFilters({});

  it("leaves the defaults out of the URL", () => {
    expect(filterHref("/meta", defaults, {})).toBe("/meta");
  });

  it("leaves the rank out of the URL (always Immortal)", () => {
    expect(filterHref("/heroes/axe", defaults, { role: 1 })).toBe(
      "/heroes/axe?role=1",
    );
  });

  it("removes a filter set to empty", () => {
    const filters = parseFilters({ role: "2" });
    expect(filterHref("/meta", filters, { role: undefined })).toBe("/meta");
  });

  it("keeps a period other than the latest day in the URL", () => {
    expect(filterHref("/dota2/meta", defaults, { period: "7d", role: 2 })).toBe(
      "/dota2/meta?role=2&period=7d",
    );
    expect(filterHref("/dota2/meta", defaults, { period: "1d" })).toBe(
      "/dota2/meta",
    );
  });

  it("keeps the role and the period in the link to a hero", () => {
    expect(
      filterHref(
        "/dota2/heroes/axe",
        parseFilters({ role: "2", period: "7d" }),
        {},
      ),
    ).toBe("/dota2/heroes/axe?role=2&period=7d");
  });
});
