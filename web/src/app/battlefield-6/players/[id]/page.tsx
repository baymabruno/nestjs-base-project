import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkPending } from "@/components/link-pending";
import { ApiError } from "@/lib/api";
import {
  getPlayer,
  typeLabel,
  type PlayerDetails,
  type PlayerWeapon,
  type PriorityTier,
} from "@/games/battlefield6/api";
import { dateTime, decimal, integer, percent } from "@/lib/format";
import { PlayerSearch } from "../../player-search";

type Props = { params: Promise<{ id: string }> };

/** How often the player is checked */
const TIER_LABELS: Record<PriorityTier, string> = {
  NEW: "aguardando a primeira verificação",
  DAILY: "verificado todo dia",
  WEEKLY: "verificado toda semana",
  MONTHLY: "verificado todo mês (parado)",
  GONE: "não encontrado, fora da amostra",
};

const PLATFORM_LABELS = { PC: "PC", PSN: "PlayStation", XBOX: "Xbox" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  try {
    return { title: (await getPlayer(id))?.player.name ?? "Jogador" };
  } catch {
    return { title: "Jogador" };
  }
}

function WeaponsTable({ weapons }: { weapons: PlayerWeapon[] }) {
  return (
    <div className="table-wrap">
      <table className="weapon-table player-weapons">
        <thead>
          <tr>
            <th className="text-left">Arma</th>
            <th>Minutos</th>
            <th>Kills</th>
            <th>KPM</th>
            <th>Precisão</th>
            <th>Headshot</th>
          </tr>
        </thead>
        <tbody>
          {weapons.map((weapon) => (
            <tr key={weapon.id}>
              <td className="text-left">
                <Link
                  href={`/battlefield-6/weapons/${weapon.slug}`}
                  className="hero-cell weapon-cell"
                >
                  {weapon.image && (
                    <Image
                      unoptimized
                      src={weapon.image}
                      alt=""
                      width={72}
                      height={36}
                      className="weapon-thumb"
                    />
                  )}
                  <span className="weapon-name">
                    {weapon.name}
                    <small>{typeLabel(weapon.type)}</small>
                  </span>
                  <LinkPending />
                </Link>
              </td>
              <td>{integer(weapon.minutes)}</td>
              <td>{integer(weapon.kills)}</td>
              <td>{decimal(weapon.kpm)}</td>
              <td>{percent(weapon.accuracy)}</td>
              <td>{percent(weapon.headshotRate, 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A player of the sample: the last 7 days and the totals of the profile */
export default async function PlayerPage({ params }: Props) {
  const { id } = await params;

  let data: PlayerDetails | null;
  try {
    data = await getPlayer(id);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <p className="notice">
        Não foi possível carregar este jogador agora. Tente de novo em alguns
        instantes.
      </p>
    );
  }
  if (!data) notFound();
  const { player, recent, total } = data;
  const name = player.name ?? `Jogador ${player.id}`;
  const sum = (weapons: PlayerWeapon[], key: "minutes" | "kills") =>
    weapons.reduce((value, weapon) => value + weapon[key], 0);
  const stats = [
    { label: "Minutos em 7 dias", value: integer(sum(recent, "minutes")) },
    { label: "Kills em 7 dias", value: integer(sum(recent, "kills")) },
    { label: "Minutos no total", value: integer(sum(total, "minutes")) },
    { label: "Kills no total", value: integer(sum(total, "kills")) },
  ];

  return (
    <>
      <p className="breadcrumb">
        <Link href="/battlefield-6">
          Battlefield 6
          <LinkPending />
        </Link>{" "}
        / {name}
      </p>
      <h1>{name}</h1>
      <p className="subtitle">
        {PLATFORM_LABELS[player.platform]} · {TIER_LABELS[player.tier]}
        {player.lastCheckedAt
          ? ` · última verificação em ${dateTime(player.lastCheckedAt)}`
          : ""}
        {player.lastActiveAt
          ? ` · atividade notada pela última vez em ${dateTime(player.lastActiveAt)}`
          : ""}
      </p>
      <PlayerSearch />
      <div className="summary">
        {stats.map((stat) => (
          <div key={stat.label} className="stat">
            <div className="stat-label">{stat.label}</div>
            <div className="stat-value">{stat.value}</div>
          </div>
        ))}
      </div>
      <h2 className="section-title">Últimos 7 dias</h2>
      {recent.length > 0 ? (
        <WeaponsTable weapons={recent} />
      ) : (
        <p className="notice">
          {player.lastCheckedAt
            ? "Nenhuma partida desde as verificações dos últimos 7 dias. A primeira verificação só registra o total; as próximas mostram o que mudou."
            : "O perfil entra na próxima coleta."}
        </p>
      )}
      <h2 className="section-title">Total da conta</h2>
      {total.length > 0 ? (
        <WeaponsTable weapons={total} />
      ) : (
        <p className="notice">Ainda sem armas registradas.</p>
      )}
    </>
  );
}
