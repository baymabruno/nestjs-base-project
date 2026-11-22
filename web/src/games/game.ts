import type { LucideIcon } from "lucide-react";
import type { GameSlug } from "./site";

/** A game of the site: what the header, the home page and the footer show */
export interface Game {
  /** GAME of a site of this game only */
  slug: GameSlug;
  name: string;
  /** first page of the game */
  href: string;
  Icon: LucideIcon;
  /** what the game card of the home page says */
  description: string;
  /** where the data comes from, in the footer */
  credits: React.ReactNode;
}
