// The game of this site: a container per game sets GAME (dota2 or
// battlefield-6) at runtime, so the same image serves either game; without
// GAME, the site serves every game. No React here: proxy.ts imports it.

/** The routes of each game, by its GAME value (the prefix of its API routes) */
export const GAME_PATHS = {
  dota2: { prefix: "/dota2", home: "/dota2/meta" },
  "battlefield-6": { prefix: "/battlefield-6", home: "/battlefield-6" },
} as const;

export type GameSlug = keyof typeof GAME_PATHS;

const isGameSlug = (value: string): value is GameSlug =>
  Object.hasOwn(GAME_PATHS, value);

/** The game of this site; null: every game */
export function siteGame(value = process.env.GAME): GameSlug | null {
  if (!value) return null;
  if (!isGameSlug(value)) {
    throw new Error(`Unknown GAME "${value}" (use dota2 or battlefield-6)`);
  }
  return value;
}

/**
 * What the site does with a path: on a site of one game, the home page goes
 * to the game and the pages of the other games do not exist
 */
export function routeFor(
  pathname: string,
  game: GameSlug | null,
): { redirect: string } | "not-found" | "next" {
  if (!game) return "next";
  if (pathname === "/") return { redirect: GAME_PATHS[game].home };
  const other = Object.entries(GAME_PATHS).some(
    ([slug, { prefix }]) =>
      slug !== game && (pathname === prefix || pathname.startsWith(`${prefix}/`)),
  );
  return other ? "not-found" : "next";
}
