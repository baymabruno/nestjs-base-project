import { Search } from "lucide-react";
import { PLATFORMS } from "@/lib/battlefield6";

/**
 * Search of a player by the exact name: a plain form (GET
 * /battlefield-6/players?name=...), so it works without JavaScript
 */
export function PlayerSearch({
  name,
  platform,
}: {
  name?: string;
  platform?: string;
}) {
  return (
    <form
      className="player-search"
      action="/battlefield-6/players"
      role="search"
    >
      <Search className="title-icon" aria-hidden="true" />
      <input
        className="table-search"
        type="search"
        name="name"
        required
        minLength={2}
        maxLength={64}
        defaultValue={name}
        placeholder="Buscar jogador pelo nome exato"
        aria-label="Nome do jogador"
      />
      <select
        name="platform"
        defaultValue={platform ?? "pc"}
        aria-label="Plataforma"
      >
        {PLATFORMS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <button type="submit">Buscar</button>
    </form>
  );
}
