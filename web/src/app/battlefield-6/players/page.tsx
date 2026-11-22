import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LinkPending } from "@/components/link-pending";
import { ApiError } from "@/lib/api";
import {
  PLATFORMS,
  searchPlayer,
  type Platform,
} from "@/games/battlefield6/api";
import { PlayerSearch } from "../player-search";

export const metadata: Metadata = { title: "Buscar jogador" };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

/**
 * Result of the player search: a player found opens the profile (and enters
 * the sample of the collection); otherwise the search again
 */
export default async function PlayersPage({ searchParams }: Props) {
  const params = await searchParams;
  const name = first(params.name);
  const platform = (PLATFORMS.find((item) => item.value === first(params.platform))
    ?.value ?? "pc") as Platform;

  let message: string;
  if (name.length < 2 || name.length > 64) {
    message = "Digite o nome do jogador, com 2 a 64 letras.";
  } else {
    let found;
    try {
      found = await searchPlayer(name, platform);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      found = undefined;
    }
    // outside the try: redirect works by throwing
    if (found && found !== "limited" && found !== "queued") {
      redirect(`/battlefield-6/players/${found.id}`);
    }
    message =
      found === "limited"
        ? "Muitas buscas seguidas. Espere um minuto e tente de novo."
        : found === null
          ? `Jogador não encontrado: nenhum jogador com o nome "${name}" nessa plataforma. O nome precisa ser exato (no PC, o nome da conta EA).`
          : found === "queued"
            ? `A GameTools não respondeu agora. O nome "${name}" entrou na fila e será procurado na próxima coleta: se o jogador existir, ele entra na amostra.`
            : "Não foi possível buscar agora. Tente de novo em alguns instantes.";
  }

  return (
    <>
      <p className="breadcrumb">
        <Link href="/battlefield-6">
          Battlefield 6
          <LinkPending />
        </Link>{" "}
        / Buscar jogador
      </p>
      <h1>Buscar jogador</h1>
      <PlayerSearch name={name} platform={platform} />
      <p className="notice">{message}</p>
    </>
  );
}
