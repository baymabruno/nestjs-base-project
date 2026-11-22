import { describe, expect, it } from "vitest";
import {
  legacyWeaponFilters,
  parseWeaponFilters,
  parseWeaponWindow,
  weaponHref,
  weaponsHref,
} from "./filters";

describe("parseWeaponFilters", () => {
  it("reads the window, the range and the type, in any order", () => {
    expect(parseWeaponFilters()).toEqual({
      window: "total",
      range: undefined,
      type: undefined,
    });
    expect(parseWeaponFilters(["smgs", "24h", "short"])).toEqual({
      window: "24h",
      range: "short",
      type: "smgs",
    });
  });

  it("rejects an unknown segment, the default window and two of a kind", () => {
    expect(parseWeaponFilters(["rifles"])).toBeNull();
    expect(parseWeaponFilters(["total"])).toBeNull();
    expect(parseWeaponFilters(["24h", "7d"])).toBeNull();
  });
});

describe("weaponsHref", () => {
  it("writes the window, the range and the type, the defaults out", () => {
    expect(weaponsHref({ window: "total" })).toBe("/battlefield-6");
    expect(weaponsHref({ window: "7d", type: "smgs", range: "long" })).toBe(
      "/battlefield-6/7d/long/smgs",
    );
  });
});

describe("weapon page", () => {
  it("keeps the window in the path", () => {
    expect(weaponHref("m433", "total")).toBe("/battlefield-6/weapons/m433");
    expect(weaponHref("m433", "24h")).toBe("/battlefield-6/weapons/m433/24h");
    expect(parseWeaponWindow()).toBe("total");
    expect(parseWeaponWindow(["7d"])).toBe("7d");
    expect(parseWeaponWindow(["short"])).toBeNull();
    expect(parseWeaponWindow(["7d", "24h"])).toBeNull();
  });
});

describe("legacyWeaponFilters", () => {
  it("reads the query of the older links, to redirect them", () => {
    expect(
      legacyWeaponFilters({ window: "24h", range: "short", type: "smgs" }),
    ).toEqual({ window: "24h", range: "short", type: "smgs" });
    expect(legacyWeaponFilters({ window: "30d" })).toEqual({
      window: "total",
      range: undefined,
      type: undefined,
    });
    expect(legacyWeaponFilters({})).toBeNull();
  });
});
