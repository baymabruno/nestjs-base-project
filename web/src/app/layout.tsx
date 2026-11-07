import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Dota Metrics", template: "%s · Dota Metrics" },
  description:
    "Meta de Dota 2: taxa de vitória, contestação e nota dos heróis em partidas públicas de alto rank",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="site-header">
          <Link href="/meta" className="brand">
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
