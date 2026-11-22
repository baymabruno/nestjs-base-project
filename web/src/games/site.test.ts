import { describe, expect, it } from "vitest";
import { routeFor, siteGame } from "./site";

describe("siteGame", () => {
  it("is every game without GAME", () => {
    expect(siteGame(undefined)).toBeNull();
    expect(siteGame("")).toBeNull();
  });

  it("is the game of the container", () => {
    expect(siteGame("battlefield-6")).toBe("battlefield-6");
  });

  it("rejects an unknown game", () => {
    expect(() => siteGame("quake")).toThrow('Unknown GAME "quake"');
  });
});

describe("routeFor", () => {
  it("leaves every page of a site of every game", () => {
    expect(routeFor("/", null)).toBe("next");
    expect(routeFor("/battlefield-6", null)).toBe("next");
  });

  it("sends the home page to the game", () => {
    expect(routeFor("/", "dota2")).toEqual({ redirect: "/dota2/meta" });
    expect(routeFor("/", "battlefield-6")).toEqual({ redirect: "/battlefield-6" });
  });

  it("hides the pages of the other game", () => {
    expect(routeFor("/battlefield-6/weapons/m4", "dota2")).toBe("not-found");
    expect(routeFor("/dota2", "battlefield-6")).toBe("not-found");
    expect(routeFor("/dota2/heroes/antimage", "dota2")).toBe("next");
    // a prefix, not a part of another word
    expect(routeFor("/dota2x", "battlefield-6")).toBe("next");
  });
});
