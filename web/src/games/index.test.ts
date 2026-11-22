import { afterEach, describe, expect, it, vi } from "vitest";
import { siteGames } from "./index";

describe("siteGames", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows every game without GAME", () => {
    vi.stubEnv("GAME", "");
    expect(siteGames().map(({ slug }) => slug)).toEqual([
      "dota2",
      "battlefield-6",
    ]);
  });

  it("shows only the game of a site per game", () => {
    vi.stubEnv("GAME", "dota2");
    expect(siteGames().map(({ slug }) => slug)).toEqual(["dota2"]);
  });
});
