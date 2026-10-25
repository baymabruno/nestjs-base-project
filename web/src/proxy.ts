import { NextResponse, type NextRequest } from "next/server";
import {
  isLocale,
  LOCALE_COOKIE,
  matchLocale,
  type Locale,
} from "@/i18n/config";

// a year: the language chosen in the menu (or the last one visited) is kept
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Every page lives under its language (/pt/meta, /en/meta). A path without one
 * (/, /meta, an older link) goes to the language last used, from the cookie,
 * or else the one the browser prefers among pt, en and es (English otherwise).
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1];

  if (isLocale(first)) {
    const response = NextResponse.next();
    if (request.cookies.get(LOCALE_COOKIE)?.value !== first) {
      response.cookies.set(LOCALE_COOKIE, first, {
        path: "/",
        maxAge: COOKIE_MAX_AGE,
        sameSite: "lax",
      });
    }
    return response;
  }

  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(saved)
    ? saved
    : matchLocale(request.headers.get("accept-language"));
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "/meta" : pathname}`;
  const response = NextResponse.redirect(url);
  // the target depends on the visitor: never cached (e.g. by Firebase Hosting)
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // pages only: not the Next.js files or the files of public/ (with a dot)
  matcher: ["/((?!_next|.*\\..*).*)"],
};
