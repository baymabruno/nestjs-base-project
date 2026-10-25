import { createElement, Fragment, type ReactNode } from "react";
import type { Locale } from "./config";
import en from "./dictionaries/en.json";
import es from "./dictionaries/es.json";
import pt from "./dictionaries/pt.json";

// pt.json is the source; en.json and es.json come from the Google Cloud
// Translation API (npm run i18n:translate) and have the same keys
export type Dictionary = typeof pt;

const dictionaries: Record<Locale, Dictionary> = { pt, en, es };

export const getDictionary = (locale: Locale): Dictionary =>
  dictionaries[locale];

export { fill } from "./fill";

/** Like fill, with elements (e.g. links) in the place of some names */
export function rich(
  template: string,
  values: Record<string, ReactNode>,
): ReactNode {
  return template
    .split(/(\{\w+\})/)
    .map((part, index) =>
      createElement(
        Fragment,
        { key: index },
        /^\{\w+\}$/.test(part) && part.slice(1, -1) in values
          ? values[part.slice(1, -1)]
          : part,
      ),
    );
}
