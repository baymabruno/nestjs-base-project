import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  LanguageMenu,
  LanguageMenuFallback,
} from "@/components/language-menu";
import { isLocale, localeTags, locales } from "@/i18n/config";
import { getDictionary, rich } from "@/i18n/dictionaries";
import "../globals.css";

// address of the site, for the links between languages (hreflang)
const SITE_URL = process.env.SITE_URL ?? "https://dota-metrics.web.app";

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: "Dota Metrics", template: "%s · Dota Metrics" },
    description: getDictionary(lang).site.description,
  };
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = getDictionary(lang).site;
  return (
    <html lang={localeTags[lang]}>
      <body>
        <header className="site-header">
          <Link href={`/${lang}/meta`} className="brand">
            Dota Metrics
          </Link>
          <nav>
            <Link href={`/${lang}/meta`}>Meta</Link>
          </nav>
          <Suspense fallback={<LanguageMenuFallback current={lang} />}>
            <LanguageMenu current={lang} label={t.language} />
          </Suspense>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          {rich(t.footer, {
            opendota: (
              <a
                href="https://www.opendota.com"
                target="_blank"
                rel="noreferrer"
              >
                OpenDota
              </a>
            ),
          })}
        </footer>
      </body>
    </html>
  );
}
