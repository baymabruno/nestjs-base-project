import type { Metadata } from "next";
import { localeTags, locales, type Locale } from "./config";

/**
 * The page itself as canonical, and the same page in every language
 * (hreflang), for the search engines. path: without the language ("/meta")
 */
export const alternates = (
  lang: Locale,
  path: string,
): Metadata["alternates"] => ({
  canonical: `/${lang}${path}`,
  languages: {
    ...Object.fromEntries(
      locales.map((locale) => [localeTags[locale], `/${locale}${path}`]),
    ),
    "x-default": `/en${path}`,
  },
});
