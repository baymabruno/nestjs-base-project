import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Loadouts } from "../loadouts";
import {
  legacyWeaponFilters,
  parseWeaponWindow,
  weaponHref,
} from "@/games/battlefield6/filters";
import { LinkPending } from "@/components/link-pending";
import { ApiError } from "@/lib/api";
import {
  windowPhrase,
  DEFAULT_WINDOW,
  getWeapon,
  rangeLabel,
  RANGES,
  typeLabel,
  WINDOWS,
  type Weapon,
  type WeaponDetails,
} from "@/games/battlefield6/api";
import { decimal, integer, percent } from "@/lib/format";
import { ttkLabel } from "@/games/battlefield6/format";

type Props = {
  /** the weapon, then the window: /battlefield-6/weapons/m433/7d */
  params: Promise<{ slug: string; filters?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    return { title: (await getWeapon(slug, DEFAULT_WINDOW))?.name ?? "Arma" };
  } catch {
    return { title: "Arma" };
  }
}

const seconds = (value: number | null) =>
  value === null ? "–" : `${decimal(value)} s`;

const INDICES = [
  {
    key: "hipfire",
    label: "Hipfire",
    title: "Dispersão sem mirar depois de 5 tiros: quanto menor, maior o índice",
  },
  {
    key: "precision",
    label: "Precisão",
    title: "Dispersão mirando depois de 5 tiros: quanto menor, maior o índice",
  },
  {
    key: "control",
    label: "Controle",
    title: "Recuo de um tiro mirando, com a variação lateral: quanto menor, maior o índice",
  },
] as const;

/** Hipfire, precision and control: 0 to 100 among all the weapons */
function Indices({
  indices,
}: {
  indices: NonNullable<NonNullable<WeaponDetails["specs"]>["indices"]>;
}) {
  return (
    <dl className="weapon-indices">
      {INDICES.map(({ key, label, title }) => {
        const value = indices[key];
        return (
          <div key={key} title={title}>
            <dt>{label}</dt>
            <dd>
              <span className="index-track" aria-hidden="true">
                <span
                  className="index-fill"
                  style={{ width: `${value ?? 0}%` }}
                />
              </span>
              <strong>{value ?? "–"}</strong>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * How the weapon is used: the share of each range (the kills without aiming
 * are short; those aiming, the range of the weapon) and its score in each
 */
function Usage({
  weapon,
  effective,
}: {
  weapon: Weapon;
  effective: number | null;
}) {
  if (!weapon.ranges) return null;
  const ranges = weapon.ranges;
  return (
    <section className="card">
      <h2>Como é usada</h2>
      <div className="range-bar" aria-hidden="true">
        {RANGES.map((range) =>
          ranges[range.value].share > 0 ? (
            <span
              key={range.value}
              className={`range-${range.value}`}
              style={{ width: `${ranges[range.value].share * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <div className="table-wrap">
        <table className="damage-table">
          <thead>
            <tr>
              <th className="text-left">Alcance</th>
              <th title="Parcela do uso da arma neste alcance">Uso da arma</th>
              <th title="Parcela da arma no tempo de todas as armas neste alcance">
                Uso no alcance
              </th>
              <th title="Nota entre as armas com nota que têm pelo menos 20% do uso no alcance">
                Nota
              </th>
              <th>TTK</th>
            </tr>
          </thead>
          <tbody>
            {RANGES.map((range) => {
              const stat = ranges[range.value];
              return (
                <tr key={range.value}>
                  <td className="text-left">
                    <span className={`range-dot range-${range.value}`} />
                    {range.label} <small className="muted">({range.hint})</small>
                  </td>
                  <td>{percent(stat.share, 0)}</td>
                  <td>{percent(stat.usageRate)}</td>
                  <td>
                    {stat.score === null || !stat.tier ? (
                      "–"
                    ) : (
                      <span className={`hero-score tier-${stat.tier}`}>
                        {stat.tier}
                        <strong>{stat.score}</strong>
                      </span>
                    )}
                  </td>
                  <td title={`a ${range.meters} m`}>{ttkLabel(stat.ttk)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="hint">
        {weapon.hipfireRate === null || weapon.hipfireRate === undefined
          ? "Sem kills na janela: o uso fica todo no alcance da arma."
          : `${percent(weapon.hipfireRate, 0)} dos kills foram sem mirar (curto alcance); os mirando contam no alcance ${weapon.rangeClass ? rangeLabel(weapon.rangeClass).toLowerCase() : ""} da arma`}
        {effective !== null
          ? `, que mantém o mesmo número de tiros para abater até ${effective} m.`
          : "."}
      </p>
    </section>
  );
}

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
        {specs.indices && <Indices indices={specs.indices} />}
        <p className="hint">
          Índices de 0 a 100 pela posição entre todas as armas: 100 é a melhor.
          Dados do Sym.gg, sem acessórios.
        </p>
      </section>
      <section className="card">
        <h2>Dano e TTK por distância</h2>
        <div className="table-wrap">
          <table className="damage-table">
            <thead>
              <tr>
                <th className="text-left">Distância</th>
                <th>Dano{specs.pellets > 1 ? " por chumbo" : ""}</th>
                <th title="Tiros no corpo para abater">STK</th>
                <th>TTK</th>
              </tr>
            </thead>
            <tbody>
              {specs.damage.map((point) => {
                const ttk = specs.ttk.find((item) => item.meters === point.meters);
                return (
                  <tr key={point.meters}>
                    <td className="text-left">{point.meters} m</td>
                    <td className="damage-cell">
                      <span
                        className="damage-bar"
                        style={{ width: `${(point.damage / maxDamage) * 100}%` }}
                        aria-hidden="true"
                      />
                      <span className="damage-value">
                        {decimal(point.damage, point.damage % 1 ? 1 : 0)}
                      </span>
                    </td>
                    <td>{ttk?.shots ?? "–"}</td>
                    <td>{ttkLabel(ttk?.ms)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">
          STK e TTK: tiros e tempo para abater um soldado com vida cheia, com
          todos os tiros no corpo.{" "}
          {specs.pellets > 1
            ? "Escopetas não têm TTK: o dano depende de quantos chumbos acertam."
            : ""}
        </p>
      </section>
    </div>
  );
}

export default async function WeaponPage({ params, searchParams }: Props) {
  const { slug, filters } = await params;
  // an older link with the window in the query: to the path
  const legacy = legacyWeaponFilters(await searchParams);
  if (legacy) permanentRedirect(weaponHref(slug, legacy.window));
  const window = parseWeaponWindow(filters);
  if (!window) notFound();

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
    {
      label: "Kills por vida",
      value:
        weapon.killsPerLife === null || weapon.killsPerLife === undefined
          ? "–"
          : decimal(weapon.killsPerLife),
    },
    { label: "Multikills", value: percent(weapon.multiKillRate ?? null) },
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
            href={weaponHref(slug, tab.value)}
            aria-current={tab.value === window ? "page" : undefined}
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
          {windowPhrase(window)}.
        </p>
      )}
      <Loadouts
        loadouts={data.loadouts}
        attachments={data.attachments}
        weapon={{
          name: data.name,
          image: data.image,
          damage: specs?.damage[0]?.damage ?? null,
          rpm: specs?.rpm ?? null,
          magSize: specs?.magSize ?? null,
        }}
      />
      {weapon && (
        <Usage weapon={weapon} effective={data.range?.effective ?? null} />
      )}
      {specs ? (
        <Specs specs={specs} />
      ) : (
        <p className="notice">O Sym.gg ainda não tem os atributos desta arma.</p>
      )}
      <p className="hint">
        Uso e kills: o que os jogadores da amostra fizeram{" "}
        {windowPhrase(window)}{" "}
        (GameTools Network). Atributos: Sym.gg
        {data.specsVersion ? `, versão ${data.specsVersion}` : ""}.
      </p>
    </>
  );
}
