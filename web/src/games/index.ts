// The games of the site, each one in its own folder (games/<game>): its client
// of the API, its formats and components. Its pages are in app/<game>.

import { battlefield6 } from "./battlefield6/game";
import { dota2 } from "./dota2/game";
import { siteGame } from "./site";

export type { Game } from "./game";

/** In the order of the header and of the home page */
export const GAMES = [dota2, battlefield6];

/**
 * The games this site shows: only its game on a site per game (GAME). Reads
 * GAME at runtime: call it while rendering, after connection()
 */
export function siteGames() {
  const game = siteGame();
  return game ? GAMES.filter(({ slug }) => slug === game) : GAMES;
}
