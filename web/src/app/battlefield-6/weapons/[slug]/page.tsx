import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LinkPending } from "@/components/link-pending";
import { ApiError } from "@/lib/api";
import {
  getWeapon,
  parseWindow,
  typeLabel,
  WINDOWS,
  type WeaponDetails,
} from "@/lib/battlefield6";
import { decimal, integer, percent, ttkLabel } from "@/lib/format";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    return { title: (await getWeapon(slug, "7d"))?.name ?? "Arma" };
  } catch {
    return { title: "Arma" };
  }
}

const seconds = (value: number | null) =>
  value === null ? "–" : `${decimal(value)} s`;

function Specs({ specs }: { specs: NonNullable<WeaponDetails["specs"]> }) {
  const rows = [
    { label: "Cadência", value: `${integer(specs.rpm)} RPM` },
    { label: "Pente", value: integer(specs.magSize) },
    ...(specs.pellets > 1
      ? [{ label: "Chumbos por tiro", value: integer(specs.pellets) }]
      : []),
    { label: "Velocidade da bala", value: `${integer(specs.velocity)} m/s` },
    { label: "Recarga", value: seconds(specs.reloadSeconds) },
    { label: "Recarga vazia", value: seconds(specs.reloadEmptySeconds) },
    { label: "Sacar", value: seconds(specs.deploySeconds) },
    { label: "Munição", value: specs.ammo ?? "–" },
  ];
  const maxDamage = Math.max(...specs.damage.map((point) => point.damage), 1);
  return (
    <div className="grid-2">
      <section className="card">
        <h2>Atributos</h2>
        <dl className="kpi-strip weapon-specs">
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="card">
        <h2>Dano e TTK por distância</h2>
        <div className="table-wrap">
          <table className="hero-table damage-table">
            <thead>
              <tr>
                <th className="text-left">Distância</th>
                <th>Dano{specs.pellets > 1 ? " por chumbo" : ""}</th>
                <th>TTK</th>
              </tr>
            </thead>
            <tbody>
              {specs.damage.map((point) => {
                const ttk = specs.ttk.find((item) => item.meters === point.meters);
                return (
                  <tr key={point.meters}>
                    <td className="text-left">{point.meters} m</td>
                    <td>
                      <span
                        className="damage-bar"
                        style={{ width: `${(point.damage / maxDamage) * 100}%` }}
                        aria-hidden="true"
                      />
                      {decimal(point.damage, point.damage % 1 ? 1 : 0)}
                    </td>
                    <td>
                      {ttkLabel(ttk?.ms)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">
          TTK: tempo para abater um soldado com vida cheia, com todos os tiros no
          corpo.{" "}
          {specs.pellets > 1
            ? "Escopetas não têm TTK: o dano depende de quantos chumbos acertam."
            : ""}
        </p>
      </section>
    </div>
  );
}

export default async function WeaponPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const window = parseWindow((await searchParams).window);

  let data: WeaponDetails | null;
  try {
    data = await getWeapon(slug, window);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <p className="notice">
        Não foi possível carregar esta arma agora. Tente de novo em alguns
        instantes.
      </p>
    );
  }
  if (!data) notFound();
  const { weapon, specs } = data;
  const usage = weapon && [
    {
      label: "Nota",
      value: weapon.score === null ? "–" : `${weapon.tier} ${weapon.score}`,
    },
    { label: "Pick rate", value: percent(weapon.pickRate) },
    { label: "Jogadores", value: integer(weapon.players) },
    { label: "Uso", value: percent(weapon.usageRate) },
    { label: "Minutos", value: integer(weapon.minutes) },
    { label: "Kills", value: integer(weapon.kills) },
    { label: "KPM", value: decimal(weapon.kpm) },
    { label: "KPM ajustado", value: decimal(weapon.adjustedKpm) },
    { label: "Dano por minuto", value: integer(weapon.dpm) },
    { label: "Precisão", value: percent(weapon.accuracy) },
    { label: "Headshot", value: percent(weapon.headshotRate) },
  ];

  return (
    <>
      <p className="breadcrumb">
        <Link href="/battlefield-6">
          Battlefield 6
          <LinkPending />
        </Link>{" "}
        / {data.name}
      </p>
      <header className="weapon-header">
        {data.image && (
          <Image unoptimized src={data.image} alt="" width={240} height={120} />
        )}
        <div>
          <h1>{data.name}</h1>
          <p className="subtitle">
            {typeLabel(data.type)}
            {data.season ? ` · temporada ${data.season.number}` : ""}
            {weapon && weapon.score === null
              ? " · amostra pequena na janela, sem nota"
              : ""}
          </p>
        </div>
      </header>
      <nav className="role-tabs window-tabs" aria-label="Período">
        {WINDOWS.map((tab) => (
          <Link
            key={tab.value}
            href={
              tab.value === "7d"
                ? `/battlefield-6/weapons/${slug}`
                : `/battlefield-6/weapons/${slug}?window=${tab.value}`
            }
            aria-selected={tab.value === window}
            scroll={false}
          >
            {tab.label}
            <LinkPending />
          </Link>
        ))}
      </nav>
      {usage ? (
        <div className="summary">
          {usage.map((stat) => (
            <div key={stat.label} className="stat">
              <div className="stat-label">{stat.label}</div>
              <div className="stat-value">{stat.value}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="notice">
          Nenhum jogador da amostra usou esta arma{" "}
          {window === "24h" ? "nas últimas 24 horas" : "nos últimos 7 dias"}.
        </p>
      )}
      {specs ? (
        <Specs specs={specs} />
      ) : (
        <p className="notice">O Sym.gg ainda não tem os atributos desta arma.</p>
      )}
      <p className="hint">
        Uso e kills: o que os jogadores da amostra fizeram{" "}
        {window === "24h" ? "nas últimas 24 horas" : "nos últimos 7 dias"}{" "}
        (GameTools Network). Atributos: Sym.gg
        {data.specsVersion ? `, versão ${data.specsVersion}` : ""}.
      </p>
    </>
  );
}
