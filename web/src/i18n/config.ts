// Languages of the site: the first part of every path (/pt/meta, /en/meta)

export const locales = ["pt", "en", "es"] as const;
export type Locale = (typeof locales)[number];

/** Browsers in any other language get the site in English */
export const defaultLocale: Locale = "en";

/** Cookie with the chosen language: Firebase Hosting only forwards __session */
export const LOCALE_COOKIE = "__session";

/** BCP 47 tag of each language, for <html lang>, Intl and hreflang */
export const localeTags: Record<Locale, string> = {
  pt: "pt-BR",
  en: "en-US",
  es: "es-ES",
};

export const isLocale = (value: string | undefined): value is Locale =>
  locales.includes(value as Locale);

/**
 * The supported language the browser prefers, from the Accept-Language
 * header ("pt-BR,pt;q=0.9,en;q=0.8"), by quality and then by order
 */
export function matchLocale(acceptLanguage: string | null | undefined): Locale {
  const preferred = (acceptLanguage ?? "")
    .split(",")
    .map((part, index) => {
      const [tag, ...options] = part.trim().split(";");
      const quality = options
        .map((option) => option.trim())
        .find((option) => option.startsWith("q="));
      return {
        language: tag.toLowerCase().split("-")[0],
        quality: quality ? Number(quality.slice(2)) : 1,
        index,
      };
    })
    .filter((entry) => entry.language && entry.quality > 0)
    .sort((a, b) => b.quality - a.quality || a.index - b.index);
  return (
    preferred.map((entry) => entry.language).find(isLocale) ?? defaultLocale
  );
}

/** The same path in another language: /pt/meta?role=1 -> /en/meta?role=1 */
export function localizedPath(path: string, locale: Locale): string {
  const [, first, ...rest] = path.split("/");
  const tail = isLocale(first) ? rest : [first, ...rest].filter(Boolean);
  return `/${[locale, ...tail].join("/")}`;
}
