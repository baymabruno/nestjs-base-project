import { Crosshair } from "lucide-react";
import type { Game } from "../game";
import { GAME_PATHS } from "../site";

export const battlefield6: Game = {
  slug: "battlefield-6",
  name: "Battlefield 6",
  href: GAME_PATHS["battlefield-6"].home,
  Icon: Crosshair,
  description:
    "As armas da temporada atual: uso, kills por minuto, precisão, TTK e nota, com a busca de jogadores.",
  credits: (
    <>
      perfis da{" "}
      <a href="https://gametools.network" target="_blank" rel="noreferrer">
        GameTools Network
      </a>{" "}
      e atributos do{" "}
      <a href="https://sym.gg" target="_blank" rel="noreferrer">
        Sym.gg
      </a>
    </>
  ),
};
