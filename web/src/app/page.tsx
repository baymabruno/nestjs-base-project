import Link from "next/link";
import { Crosshair, Swords } from "lucide-react";
import { LinkPending } from "@/components/link-pending";

const GAMES = [
  {
    href: "/dota2/meta",
    name: "Dota 2",
    Icon: Swords,
    text: "Os heróis do patch atual em partidas Immortal: win rate, contestação, nota por função, itens e talentos.",
  },
  {
    href: "/battlefield-6",
    name: "Battlefield 6",
    Icon: Crosshair,
    text: "As armas da temporada atual: uso, kills por minuto, precisão, TTK e nota, com a busca de jogadores.",
  },
];

/** The games of the site: each one has its own pages */
export default function Home() {
  return (
    <>
      <h1>Meta do momento</h1>
      <p className="subtitle">Escolha o jogo.</p>
      <div className="game-cards">
        {GAMES.map(({ href, name, Icon, text }) => (
          <Link key={href} href={href} className="game-card">
            <Icon className="game-card-icon" aria-hidden="true" />
            <strong>{name}</strong>
            <span>{text}</span>
            <LinkPending />
          </Link>
        ))}
      </div>
    </>
  );
}
