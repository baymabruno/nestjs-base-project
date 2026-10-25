// Translates the site (src/i18n/dictionaries/pt.json) with the Google Cloud
// Translation API (the Translation LLM model, which reads the whole sentence),
// only the texts that are new or changed:
//
//   npm run i18n:translate          translate what changed
//   npm run i18n:translate -- --all translate everything again
//   npm run i18n:check              fail if a translation is missing or stale
//
// Access: the gcloud login (gcloud auth print-access-token), billed to
// GOOGLE_CLOUD_PROJECT (dota-metrics), with the Cloud Translation API enabled.
// overrides.json holds hand-written translations, which always win.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  flatten,
  isComplete,
  protect,
  restore,
  staleKeys,
  unflatten,
  type Messages,
} from "../src/i18n/translation.ts";

const DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../src/i18n/dictionaries",
);
const TARGETS = ["en", "es"] as const;
type Target = (typeof TARGETS)[number];
const PROJECT = process.env.GOOGLE_CLOUD_PROJECT ?? "dota-metrics";
const LOCATION = "us-central1";
const ENDPOINT = `https://translation.googleapis.com/v3/projects/${PROJECT}/locations/${LOCATION}:translateText`;
const MODEL = `projects/${PROJECT}/locations/${LOCATION}/models/general/translation-llm`;
// texts per request (the API takes up to 30,000 characters)
const BATCH = 20;

const file = (name: string) => join(DIR, name);
const readJson = <T,>(name: string, fallback: T): T =>
  existsSync(file(name))
    ? (JSON.parse(readFileSync(file(name), "utf8")) as T)
    : fallback;
const writeJson = (name: string, value: unknown) =>
  writeFileSync(file(name), `${JSON.stringify(value, null, 2)}\n`);

function auth(): Record<string, string> {
  const token = execFileSync("gcloud", ["auth", "print-access-token"], {
    encoding: "utf8",
  }).trim();
  return { Authorization: `Bearer ${token}`, "x-goog-user-project": PROJECT };
}

async function request(
  texts: string[],
  target: Target,
  access: Record<string, string>,
): Promise<string[]> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...access },
    body: JSON.stringify({
      contents: texts.map((text) => protect(text, target)),
      mimeType: "text/html",
      sourceLanguageCode: "pt",
      targetLanguageCode: target,
      model: MODEL,
    }),
  });
  if (!response.ok) {
    throw new Error(`Translation API ${response.status}: ${await response.text()}`);
  }
  const body = (await response.json()) as {
    translations: { translatedText: string }[];
  };
  return body.translations.map((item) => item.translatedText);
}

// attempts of a text the API broke, alone
const RETRIES = 3;

/** The translations, or null for a text the API kept breaking */
async function translate(
  texts: string[],
  target: Target,
  access: Record<string, string>,
): Promise<(string | null)[]> {
  const translated: (string | null)[] = [];
  for (let start = 0; start < texts.length; start += BATCH) {
    const batch = texts.slice(start, start + BATCH);
    const answers = await request(batch, target, access);
    for (const [index, text] of batch.entries()) {
      let html = answers[index];
      for (let attempt = 0; attempt < RETRIES && !isComplete(html, text); attempt++) {
        [html] = await request([text], target, access);
      }
      translated.push(isComplete(html, text) ? restore(html, text) : null);
    }
  }
  return translated;
}

const all = process.argv.includes("--all");
const check = process.argv.includes("--check");

const source = flatten(readJson<Messages>("pt.json", {}));
// the Portuguese text each translation came from
const sources = readJson<Record<Target, Record<string, string>>>(
  "sources.json",
  { en: {}, es: {} },
);
const overrides = readJson<Record<Target, Record<string, string>>>(
  "overrides.json",
  { en: {}, es: {} },
);

let access: ReturnType<typeof auth> | undefined;
let stale = 0;
for (const target of TARGETS) {
  const current = flatten(readJson<Messages>(`${target}.json`, {}));
  // the texts written by hand need no API
  const keys = (
    all ? Object.keys(source) : staleKeys(source, current, sources[target] ?? {})
  ).filter((key) => overrides[target]?.[key] === undefined);
  stale += keys.length;
  if (check) {
    for (const key of keys) console.error(`${target}: ${key} needs translation`);
    continue;
  }

  // texts the API broke: they stay pending for the next run
  const failed = new Set<string>();
  if (keys.length > 0) {
    access ??= auth();
    const texts = await translate(
      keys.map((key) => source[key]),
      target,
      access,
    );
    keys.forEach((key, index) => {
      const text = texts[index];
      // a lost "{name}" would break the page: keep the old text
      if (text === null) {
        console.error(`${target}: ${key} could not be translated whole`);
        process.exitCode = 1;
        failed.add(key);
        return;
      }
      current[key] = text;
    });
    console.log(`${target}: ${keys.length} texts translated`);
  }

  // the keys of pt.json, in its order (removed ones are dropped)
  const next: Record<string, string> = {};
  const nextSources: Record<string, string> = {};
  for (const key of Object.keys(source)) {
    next[key] = overrides[target]?.[key] ?? current[key];
    if (!failed.has(key)) nextSources[key] = source[key];
  }
  sources[target] = nextSources;
  writeJson(`${target}.json`, unflatten(next));
}

if (check) {
  if (stale > 0) {
    console.error("Run: npm run i18n:translate");
    process.exit(1);
  }
  console.log("Translations up to date");
} else {
  writeJson("sources.json", sources);
}
