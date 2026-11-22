import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { GAMES } from "@/games";

/** The games of the site: each one has its own pages */
export default function Home() {
  return (
    <>
      <h1>Meta do momento</h1>
      <p className="subtitle">Escolha o jogo.</p>
      <div className="game-cards">
        {GAMES.map(({ href, name, Icon, description }) => (
          <Link key={href} href={href} className="game-card">
            <Icon className="game-card-icon" aria-hidden="true" />
            <strong>{name}</strong>
            <span>{description}</span>
            <LinkPending />
          </Link>
        ))}
      </div>
    </>
  );
}
