// The games of the API: the prefix of their routes (/api/v1/<game>), the value
// of GAME and of INGESTION_GAME
export const GAMES = ['dota2', 'battlefield-6'] as const;
export type Game = (typeof GAMES)[number];

/**
 * Whether this process serves the game: a container per game has GAME set to
 * its game; without GAME, a single container serves every game
 */
export const servesGame = (
  game: Game,
  env: Record<string, string | undefined> = process.env,
) => !env.GAME || env.GAME === game;
