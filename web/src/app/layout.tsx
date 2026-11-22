import type { Metadata } from "next";
import { Chakra_Petch, JetBrains_Mono, Russo_One } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import { Fragment } from "react";
import { Hexagon } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import { siteGames } from "@/games";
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

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // GAME is read at runtime: the same image serves a site of either game
  await connection();
  const games = siteGames();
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
            {games.map(({ href, name }) => (
              <Link key={href} href={href}>
                {name}
                <LinkPending />
              </Link>
            ))}
          </nav>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          {games.map(({ name, credits }, index) => (
            <Fragment key={name}>
              {index > 0 && " "}
              {name}: {credits}.
            </Fragment>
          ))}
        </footer>
      </body>
    </html>
  );
}
