"use client";

import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { localizedPath, locales, type Locale } from "@/i18n/config";

/** Each language by its own name, with the flag of the site in it */
const LANGUAGES: Record<Locale, { name: string; flag: string }> = {
  pt: { name: "Português", flag: "/flags/br.svg" },
  en: { name: "English", flag: "/flags/us.svg" },
  es: { name: "Español", flag: "/flags/es.svg" },
};

function Flag({ locale }: { locale: Locale }) {
  return (
    <Image src={LANGUAGES[locale].flag} alt="" width={24} height={16} />
  );
}

/**
 * Menu of the header: the flag of the current language, opening the others.
 * Each option is the same page (and filters) in that language.
 */
export function LanguageMenu({
  current,
  label,
}: {
  current: Locale;
  /** "Idioma", in the current language */
  label: string;
}) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  return (
    <details className="language-menu">
      <summary aria-label={`${label}: ${LANGUAGES[current].name}`} title={label}>
        <Flag locale={current} />
        <span className="language-code">{current.toUpperCase()}</span>
      </summary>
      <ul>
        {locales.map((locale) => (
          <li key={locale}>
            {/* a full load: the whole page, header included, changes language */}
            <a
              href={`${localizedPath(pathname, locale)}${query ? `?${query}` : ""}`}
              hrefLang={locale}
              lang={locale}
              aria-current={locale === current ? "true" : undefined}
            >
              <Flag locale={locale} />
              {LANGUAGES[locale].name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Same look while the address is not known (before hydration) */
export function LanguageMenuFallback({ current }: { current: Locale }) {
  return (
    <div className="language-menu">
      <span className="language-summary">
        <Flag locale={current} />
        <span className="language-code">{current.toUpperCase()}</span>
      </span>
    </div>
  );
}
