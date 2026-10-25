import { describe, expect, it } from "vitest";
import { filterHref, parseFilters } from "./filters";

describe("parseFilters", () => {
  it("starts with the public matches of every rank and every hero", () => {
    expect(parseFilters({})).toEqual({
      source: "public",
      bracket: undefined,
      minMatches: 1,
      role: undefined,
      allRoles: undefined,
    });
  });

  it("reads the rank and the role", () => {
    expect(parseFilters({ bracket: "divine", role: "3" })).toMatchObject({
      bracket: "divine",
      role: 3,
    });
  });

  it("reads every rank from the older links (all)", () => {
    expect(parseFilters({ bracket: "all" }).bracket).toBeUndefined();
  });

  it("ignores the removed filters and invalid values", () => {
    expect(
      parseFilters({ source: "pro", min: "100", bracket: "ancient", role: "6" }),
    ).toEqual(parseFilters({}));
  });

  it("reads all roles chosen explicitly", () => {
    expect(parseFilters({ role: "all" })).toMatchObject({
      role: undefined,
      allRoles: true,
    });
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

  it("writes the rank chosen", () => {
    expect(filterHref("/meta", defaults, { bracket: "immortal" })).toBe(
      "/meta?bracket=immortal",
    );
    expect(filterHref("/meta", defaults, { bracket: undefined })).toBe("/meta");
  });

  it("keeps the rank when the role changes", () => {
    const filters = parseFilters({ bracket: "divine" });
    expect(filterHref("/heroes/axe", filters, { role: 1 })).toBe(
      "/heroes/axe?bracket=divine&role=1",
    );
  });

  it("keeps all roles chosen explicitly in the URL", () => {
    expect(filterHref("/heroes/axe", defaults, { allRoles: true })).toBe(
      "/heroes/axe?role=all",
    );
  });

  it("removes a filter set to empty", () => {
    const filters = parseFilters({ role: "2" });
    expect(filterHref("/meta", filters, { role: undefined })).toBe("/meta");
  });
});
