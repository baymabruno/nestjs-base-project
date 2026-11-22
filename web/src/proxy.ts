import { NextResponse, type NextRequest } from "next/server";
import { routeFor, siteGame } from "@/games/site";

/**
 * A site per game (GAME): the home page goes to the game, and the pages of
 * the other game answer 404
 */
export function proxy(request: NextRequest) {
  const route = routeFor(request.nextUrl.pathname, siteGame());
  if (route === "next") return NextResponse.next();
  if (route === "not-found") {
    // a path with no page: Next.js answers its not found page, with 404
    return NextResponse.rewrite(new URL("/_game-not-served", request.url));
  }
  return NextResponse.redirect(new URL(route.redirect, request.url));
}

export const config = {
  // pages only: not the files of Next.js nor the routes of app/api
  matcher: ["/((?!_next/|api/|favicon.ico).*)"],
};
