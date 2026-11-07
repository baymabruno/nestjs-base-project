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
  title: { default: "Game Metrics", template: "%s · Game Metrics" },
  description:
    "Meta de Dota 2 e Battlefield 6: os heróis e as armas mais fortes do momento, com nota e tier",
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
          <Link href="/" className="brand">
            <Hexagon className="brand-icon" aria-hidden="true" />
            Game Metrics
            <LinkPending />
          </Link>
          <nav>
            <Link href="/dota2/meta">
              Dota 2
              <LinkPending />
            </Link>
            <Link href="/battlefield-6">
              Battlefield 6
              <LinkPending />
            </Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          Dota 2: partidas da{" "}
          <a href="https://www.opendota.com" target="_blank" rel="noreferrer">
            OpenDota
          </a>{" "}
          e do{" "}
          <a href="https://stratz.com" target="_blank" rel="noreferrer">
            STRATZ
          </a>
          . Battlefield 6: perfis da{" "}
          <a href="https://gametools.network" target="_blank" rel="noreferrer">
            GameTools Network
          </a>{" "}
          e atributos do{" "}
          <a href="https://sym.gg" target="_blank" rel="noreferrer">
            Sym.gg
          </a>
          .
        </footer>
      </body>
    </html>
  );
}
