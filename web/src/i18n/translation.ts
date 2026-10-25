// Helpers of the translation script (scripts/translate.mts): the Portuguese
// dictionary is the source, and the others come from the Google Cloud
// Translation API

export type Messages = { [key: string]: string | Messages };

/** { a: { b: "x" } } -> { "a.b": "x" } */
export function flatten(messages: Messages, prefix = ""): Record<string, string> {
  return Object.entries(messages).reduce<Record<string, string>>(
    (flat, [key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return typeof value === "string"
        ? { ...flat, [path]: value }
        : { ...flat, ...flatten(value, path) };
    },
    {},
  );
}

/** { "a.b": "x" } -> { a: { b: "x" } } */
export function unflatten(flat: Record<string, string>): Messages {
  const messages: Messages = {};
  for (const [path, value] of Object.entries(flat)) {
    const keys = path.split(".");
    let node = messages;
    for (const key of keys.slice(0, -1)) {
      node = (node[key] ??= {}) as Messages;
    }
    node[keys[keys.length - 1]] = value;
  }
  return messages;
}

/**
 * Keys to translate again: missing in the translation, or whose Portuguese
 * text changed since it was translated (sources keeps that text)
 */
export const staleKeys = (
  source: Record<string, string>,
  translated: Record<string, string>,
  sources: Record<string, string>,
): string[] =>
  Object.keys(source).filter(
    (key) => translated[key] === undefined || sources[key] !== source[key],
  );

/**
 * Words kept as they are: game terms the players use in English, names and
 * the "{name}" placeholders filled by the site
 */
export const KEEP = [
  "Dota2ProTracker",
  "Dota Metrics",
  "OpenDota",
  "STRATZ",
  "Hard Support",
  "Support",
  "Offlane",
  "Carry",
  "Mid",
  "Divine",
  "Immortal",
  "All Pick",
  "Pubs 7000+ MMR",
  "Win rate",
  "win rate",
  "Pick rate",
  "pick rate",
  "WR",
  "MMR",
  "draft",
  "tier",
  "patch",
  "builds",
  "Wilson",
];

/**
 * Terms translated by hand, the same way in every text: alone, the API
 * mistakes them ("Nota" as "Note", "Função" as "Function")
 */
export const GLOSSARY: Record<string, Record<"en" | "es", string>> = {
  contestação: { en: "contest rate", es: "tasa de disputa" },
  nota: { en: "score", es: "puntuación" },
  notas: { en: "scores", es: "puntuaciones" },
};

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// whole words only (letters with accents too)
const word = (term: string) =>
  `(?<![\\p{L}\\d-])${escapeRegExp(term)}(?![\\p{L}\\d-])`;

const KEEP_PATTERN = new RegExp(
  [
    "\\{\\w+\\}",
    ...[...KEEP, ...Object.keys(GLOSSARY)]
      .sort((a, b) => b.length - a.length)
      .map(word),
  ].join("|"),
  "giu",
);

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decodeHtml = (text: string) =>
  text.replace(/&(#x?[\da-f]+|\w+);/gi, (entity, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? entity;
    const hex = code[1].toLowerCase() === "x";
    return String.fromCodePoint(parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10));
  });

/** Whether the kept words of a text are glued to the punctuation around */
function keptWords(text: string) {
  return [...text.matchAll(KEEP_PATTERN)].map((match) => {
    const end = match.index + match[0].length;
    return {
      gluedBefore: match.index > 0 && !/\s/.test(text[match.index - 1]),
      gluedAfter: end < text.length && !/\s/.test(text[end]),
    };
  });
}

// a letter, or the end or start of another kept word
const isWordEdge = (char: string | undefined) =>
  char !== undefined && /[\p{L}\d<>]/u.test(char);

/** A glossary term in the target language, with the case of the source */
function inTarget(word: string, target: "en" | "es") {
  const term = GLOSSARY[word.toLowerCase()]?.[target];
  if (!term) {
    // a kept word in another case (e.g. "Draft") stays as written
    return word;
  }
  return word[0] === word[0].toUpperCase()
    ? term[0].toUpperCase() + term.slice(1)
    : term;
}

/** The "{name}" placeholders of a text, sorted */
export const placeholders = (text: string) =>
  (text.match(/\{\w+\}/g) ?? []).sort();

/**
 * Text sent to the API (HTML format): the kept words (and the glossary terms,
 * already translated) marked translate="no", numbered to restore the spaces
 */
export const protect = (text: string, target: "en" | "es") => {
  let index = 0;
  return escapeHtml(text).replace(
    KEEP_PATTERN,
    (match) =>
      `<span translate="no" data-k="${index++}">${inTarget(match, target)}</span>`,
  );
};

/**
 * The answer of the API back to plain text. The API puts spaces around the
 * kept words ("( STRATZ )"): next to a letter a word keeps a space, before
 * punctuation or after "(" it has none, and elsewhere it follows the source.
 */
export function restore(html: string, source: string): string {
  const words = keptWords(source);
  const text = html.replace(
    /(\s*)<span translate="no" data-k="(\d+)">(.*?)<\/span>(\s*)/g,
    (match, before: string, index: string, word: string, after: string, offset: number) => {
      const spacing = words[Number(index)];
      const previous = html[offset - 1];
      const next = html[offset + match.length];
      const spaceBefore =
        offset > 0 &&
        (isWordEdge(previous) ||
          (!/[([]/.test(previous) && before !== "" && !spacing?.gluedBefore));
      const spaceAfter =
        next !== undefined &&
        (isWordEdge(next) ||
          (!/[,.;:!?)\]]/.test(next) && after !== "" && !spacing?.gluedAfter));
      return `${spaceBefore ? " " : ""}${word}${spaceAfter ? " " : ""}`;
    },
  );
  return decodeHtml(text).replace(/\s+/g, " ").trim();
}

const count = (text: string, char: string) => text.split(char).length - 1;

/**
 * Whether the API kept a text whole: every kept word (once each), the same
 * placeholders as the source and balanced parentheses
 */
export function isComplete(html: string, source: string): boolean {
  const indexes = [...html.matchAll(/<span translate="no" data-k="(\d+)">/g)]
    .map((match) => Number(match[1]))
    .sort((a, b) => a - b);
  const expected = keptWords(source).map((_, index) => index);
  const text = restore(html, source);
  return (
    indexes.join() === expected.join() &&
    placeholders(text).join() === placeholders(source).join() &&
    count(text, "(") === count(text, ")")
  );
}
