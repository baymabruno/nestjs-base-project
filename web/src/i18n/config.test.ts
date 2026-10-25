import { describe, expect, it } from "vitest";
import { localizedPath, matchLocale } from "./config";

describe("matchLocale", () => {
  it("picks the preferred supported language", () => {
    expect(matchLocale("pt-BR,pt;q=0.9,en;q=0.8")).toBe("pt");
    expect(matchLocale("es-AR,es;q=0.9")).toBe("es");
    expect(matchLocale("en-GB")).toBe("en");
  });

  it("follows the quality, not only the order", () => {
    expect(matchLocale("en;q=0.5,es;q=0.9")).toBe("es");
  });

  it("skips the languages the site does not have", () => {
    expect(matchLocale("fr-FR,fr;q=0.9,pt;q=0.5")).toBe("pt");
  });

  it("falls back to English", () => {
    expect(matchLocale("fr-FR,de;q=0.8")).toBe("en");
    expect(matchLocale("")).toBe("en");
    expect(matchLocale(null)).toBe("en");
    expect(matchLocale("*")).toBe("en");
  });
});

describe("localizedPath", () => {
  it("swaps the language of a path", () => {
    expect(localizedPath("/pt/meta", "en")).toBe("/en/meta");
    expect(localizedPath("/es/heroes/axe", "pt")).toBe("/pt/heroes/axe");
  });

  it("adds the language to a path without one", () => {
    expect(localizedPath("/meta", "es")).toBe("/es/meta");
    expect(localizedPath("/", "en")).toBe("/en");
  });
});
