import { describe, expect, it } from "vitest";
import en from "./dictionaries/en.json";
import es from "./dictionaries/es.json";
import overrides from "./dictionaries/overrides.json";
import pt from "./dictionaries/pt.json";
import sources from "./dictionaries/sources.json";
import {
  flatten,
  isComplete,
  placeholders,
  protect,
  restore,
  staleKeys,
  unflatten,
} from "./translation";

describe("dictionaries", () => {
  const source = flatten(pt);

  it.each([
    ["en", en],
    ["es", es],
  ])("%s has every text of pt, with the same placeholders", (_, dictionary) => {
    const translated = flatten(dictionary);
    expect(Object.keys(translated)).toEqual(Object.keys(source));
    for (const key of Object.keys(source)) {
      expect(placeholders(translated[key]), key).toEqual(
        placeholders(source[key]),
      );
    }
  });
});

describe("translations", () => {
  it.each([
    ["en", en, sources.en, overrides.en],
    ["es", es, sources.es, overrides.es],
  ] as const)(
    "%s is up to date with pt (npm run i18n:translate)",
    (_, dictionary, from, handWritten) => {
      const stale = staleKeys(flatten(pt), flatten(dictionary), from).filter(
        (key) => !(key in handWritten),
      );
      expect(stale).toEqual([]);
    },
  );
});

describe("flatten and unflatten", () => {
  it("go back and forth", () => {
    const messages = { a: { b: "x", c: { d: "y" } }, e: "z" };
    expect(flatten(messages)).toEqual({ "a.b": "x", "a.c.d": "y", e: "z" });
    expect(unflatten(flatten(messages))).toEqual(messages);
  });
});

describe("staleKeys", () => {
  it("finds the new and the changed texts", () => {
    expect(
      staleKeys(
        { a: "um", b: "dois", c: "três" },
        { a: "one", b: "two" },
        { a: "um", b: "2" },
      ),
    ).toEqual(["b", "c"]);
  });
});

describe("protect and restore", () => {
  it("marks the kept words and the glossary terms", () => {
    expect(protect("A nota do {hero} em Carry", "en")).toBe(
      'A <span translate="no" data-k="0">score</span> do ' +
        '<span translate="no" data-k="1">{hero}</span> em ' +
        '<span translate="no" data-k="2">Carry</span>',
    );
  });

  it("keeps the case of a glossary term", () => {
    expect(protect("Contestação", "es")).toBe(
      '<span translate="no" data-k="0">Tasa de disputa</span>',
    );
  });

  it("matches whole words only", () => {
    expect(protect("anotação", "en")).toBe("anotação");
  });

  it("fixes the spaces the API puts around the kept words", () => {
    const source = "Dados do STRATZ, de ({count} partidas)";
    const html =
      'Data from <span translate="no" data-k="0">STRATZ</span> , of ( ' +
      '<span translate="no" data-k="1">{count}</span> matches)';
    expect(restore(html, source)).toBe("Data from STRATZ, of ({count} matches)");
  });

  it("keeps a space between two kept words", () => {
    const source = "a nota do Dota2ProTracker";
    const html =
      'the <span translate="no" data-k="1">Dota2ProTracker</span>' +
      '<span translate="no" data-k="0">score</span>';
    expect(restore(html, source)).toBe("the Dota2ProTracker score");
  });

  it("decodes the HTML entities", () => {
    expect(restore("hero&#39;s &quot;x&quot; &amp; y", "")).toBe(
      "hero's \"x\" & y",
    );
  });
});

describe("isComplete", () => {
  const source = "{count} partidas (Carry)";
  it("accepts a text with every kept word and placeholder", () => {
    const html =
      '<span translate="no" data-k="0">{count}</span> matches (' +
      '<span translate="no" data-k="1">Carry</span>)';
    expect(isComplete(html, source)).toBe(true);
  });

  it("rejects a lost kept word or unbalanced parentheses", () => {
    expect(
      isComplete('<span translate="no" data-k="0">{count}</span> (', source),
    ).toBe(false);
    expect(
      isComplete(
        '<span translate="no" data-k="0">{count}</span> matches ' +
          '<span translate="no" data-k="1">Carry</span>)',
        source,
      ),
    ).toBe(false);
  });
});
