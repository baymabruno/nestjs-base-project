import { describe, expect, it } from "vitest";
import { matchesName, pageButtons } from "./table-view";

describe("matchesName", () => {
  it("ignores case, accents, spaces and dashes", () => {
    expect(matchesName("Anti-Mage", "anti mage")).toBe(true);
    expect(matchesName("Anti-Mage", "MAGE")).toBe(true);
    expect(matchesName("Nature's Prophet", "natures")).toBe(true);
    expect(matchesName("Pudge", "pudgé")).toBe(true);
  });

  it("matches every hero with an empty search", () => {
    expect(matchesName("Axe", "")).toBe(true);
    expect(matchesName("Axe", "  ")).toBe(true);
  });

  it("leaves out the other heroes", () => {
    expect(matchesName("Axe", "pudge")).toBe(false);
  });
});

describe("pageButtons", () => {
  it("shows every page when they are few", () => {
    expect(pageButtons(0, 3)).toEqual([0, 1, 2]);
    expect(pageButtons(6, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("keeps the first pages together near the start", () => {
    expect(pageButtons(0, 9)).toEqual([0, 1, 2, 3, 4, "gap", 8]);
    expect(pageButtons(3, 9)).toEqual([0, 1, 2, 3, 4, "gap", 8]);
  });

  it("shows the current page between its neighbors in the middle", () => {
    expect(pageButtons(4, 9)).toEqual([0, "gap", 3, 4, 5, "gap", 8]);
  });

  it("keeps the last pages together near the end", () => {
    expect(pageButtons(5, 9)).toEqual([0, "gap", 4, 5, 6, 7, 8]);
    expect(pageButtons(8, 9)).toEqual([0, "gap", 4, 5, 6, 7, 8]);
  });

  it("always has the same number of positions", () => {
    for (let current = 0; current < 13; current++) {
      expect(pageButtons(current, 13)).toHaveLength(7);
    }
  });

  it("has a single page for a single page", () => {
    expect(pageButtons(0, 1)).toEqual([0]);
  });
});
