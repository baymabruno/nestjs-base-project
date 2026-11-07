import type { Metadata } from "next";
import { Chakra_Petch, JetBrains_Mono, Russo_One } from "next/font/google";
import Link from "next/link";
import { Hexagon } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import "./globals.css";

// titles: wide and geometric, in the style of esports
const heading = Russo_One({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-heading",
});

// texts: angular, but readable in long notes
const body = Chakra_Petch({
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  variable: "--font-body",
});

// numbers, labels and tables: digits of the same width
const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: { default: "Dota Metrics", template: "%s · Dota Metrics" },
  description:
    "Meta de Dota 2: taxa de vitória, contestação e nota dos heróis em partidas públicas de alto rank",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="pt-BR"
      className={`${heading.variable} ${body.variable} ${mono.variable}`}
    >
      <body>
        <header className="site-header">
          <Link href="/meta" className="brand">
            <Hexagon className="brand-icon" aria-hidden="true" />
            Dota Metrics
            <LinkPending />
          </Link>
          <nav>
            <Link href="/meta">
              Meta
              <LinkPending />
            </Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          Dados de partidas da{" "}
          <a href="https://www.opendota.com" target="_blank" rel="noreferrer">
            OpenDota
          </a>
          , atualizados a cada 15 minutos.
        </footer>
      </body>
    </html>
  );
}
