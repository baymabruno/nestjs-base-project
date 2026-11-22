import { Swords } from "lucide-react";
import type { Game } from "../game";
import { GAME_PATHS } from "../site";

export const dota2: Game = {
  slug: "dota2",
  name: "Dota 2",
  href: GAME_PATHS.dota2.home,
  Icon: Swords,
  description:
    "Os heróis do patch atual em partidas Immortal: win rate, contestação, nota por função, itens e talentos.",
  credits: (
    <>
      partidas da{" "}
      <a href="https://www.opendota.com" target="_blank" rel="noreferrer">
        OpenDota
      </a>{" "}
      e do{" "}
      <a href="https://stratz.com" target="_blank" rel="noreferrer">
        STRATZ
      </a>
    </>
  ),
};
