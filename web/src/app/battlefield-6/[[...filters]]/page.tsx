import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ListOrdered, Trophy } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import { ApiError } from "@/lib/api";
import {
  windowName,
  DEFAULT_WINDOW,
  getWeapons,
  RANGES,
  typeLabel,
  WEAPON_TYPES,
  WINDOWS,
  type MetaWindow,
  type Range,
  type Weapon,
  type Weapons,
} from "@/games/battlefield6/api";
import { dateTime, decimal, integer, percent } from "@/lib/format";
import { notFound, permanentRedirect } from "next/navigation";
import {
  legacyWeaponFilters,
  parseWeaponFilters,
  weaponHref,
  weaponsHref,
  type WeaponFilters,
} from "@/games/battlefield6/filters";
import { PlayerSearch } from "../player-search";
import { WeaponTable } from "../weapon-table";

export const metadata: Metadata = { title: "Armas" };

// cards: 3 columns and 2 rows; on a phone, 2 columns and 3 rows
const CARDS = 6;

type Props = {
  /** the window, the range and the type: /battlefield-6/24h/short/smgs */
  params: Promise<{ filters?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** "2026-10-13T12:00:00Z" -> "13/10/2026" */
const day = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(
    new Date(iso),
  );

function Tabs(state: WeaponFilters) {
  const types = [{ value: undefined, label: "Todas" }, ...WEAPON_TYPES];
  const ranges = [
    { value: undefined, label: "Geral", hint: "todas as distâncias" },
    ...RANGES,
  ];
  return (
    <>
      <nav className="role-tabs window-tabs" aria-label="Período">
        {WINDOWS.map((tab) => (
          <Link
            key={tab.value}
            href={weaponsHref({ ...state, window: tab.value })}
            aria-current={tab.value === state.window ? "page" : undefined}
            scroll={false}
          >
            {tab.label}
            <LinkPending />
          </Link>
        ))}
      </nav>
      <nav className="role-tabs window-tabs" aria-label="Alcance">
        {ranges.map((tab) => (
          <Link
            key={tab.label}
            href={weaponsHref({ ...state, range: tab.value })}
            aria-current={tab.value === state.range ? "page" : undefined}
            title={tab.hint}
            scroll={false}
          >
            {tab.label}
            <LinkPending />
          </Link>
        ))}
      </nav>
      <nav className="role-tabs" aria-label="Tipo de arma">
        {types.map((tab) => (
          <Link
            key={tab.label}
            href={weaponsHref({ ...state, type: tab.value })}
            aria-current={tab.value === state.type ? "page" : undefined}
            scroll={false}
          >
            {tab.label}
            <LinkPending />
          </Link>
        ))}
      </nav>
    </>
  );
}

/**
 * The weapons ranked in a range: the score, the usage and the TTK of that
 * range, highest score first
 */
const inRange = (weapons: Weapon[], range: Range): Weapon[] =>
  weapons
    .flatMap((weapon) => {
      const stat = weapon.ranges?.[range];
      if (!stat || stat.score === null) return [];
      return [
        {
          ...weapon,
          score: stat.score,
          tier: stat.tier,
          usageRate: stat.usageRate,
          ttk: stat.ttk,
        },
      ];
    })
    .sort((a, b) => b.score! - a.score! || b.minutes - a.minutes);

function TopWeapons({
  weapons,
  window,
}: {
  weapons: Weapon[];
  window: MetaWindow;
}) {
  const ranked = weapons.filter((weapon) => weapon.score !== null);
  if (ranked.length === 0) return null;
  return (
    <>
      <h2 className="section-title">
        <Trophy className="title-icon" aria-hidden="true" />
        Top armas
      </h2>
      <div className="weapon-cards">
        {ranked.slice(0, CARDS).map((weapon) => (
          <Link
            key={weapon.id}
            href={weaponHref(weapon.slug, window)}
            className="weapon-card"
            title={`${weapon.name}: ${integer(weapon.players)} jogadores, ${integer(weapon.minutes)} minutos`}
          >
            <LinkPending />
            <span className="weapon-card-type">{typeLabel(weapon.type)}</span>
            <span className="weapon-card-name">{weapon.name}</span>
            {weapon.image && (
              <Image
                unoptimized
                src={weapon.image}
                alt=""
                width={160}
                height={80}
                className="weapon-card-image"
              />
            )}
            <span className="weapon-card-stats">
              <span className={`hero-score tier-${weapon.tier} role-card-tag`}>
                {weapon.tier}
                <strong>{weapon.score}</strong>
              </span>
              <span>
                <strong>{decimal(weapon.kpm)}</strong> KPM
              </span>
              <span>
                <strong>{percent(weapon.pickRate)}</strong> pick
              </span>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}

function Legend({ data }: { data: Weapons }) {
  return (
    <dl className="legend">
      <dt>Período</dt>
      <dd>
        <strong>Base atual</strong> (padrão): os totais de cada arma de todos
        os jogadores da amostra, desde o começo das contas. Tem números desde a
        primeira coleta, mas mistura temporadas e versões antigas das armas.{" "}
        <strong>24 horas e 7 dias</strong>: o desempenho recente, a diferença
        entre duas verificações de cada jogador, sem passar do início da
        temporada
        {data.season
          ? ` ${data.season.number} (${day(data.season.startedAt)})`
          : ""}
        . Um jogador verificado só uma vez por semana não entra na janela de 24
        horas, porque não dá para saber o que ele fez nesse dia.
      </dd>
      <dt>Amostra</dt>
      <dd>
        {integer(data.players)} jogadores jogaram na janela. Eles entram pelos
        donos de servidores do Portal, por uma varredura de nomes da EA, pelas
        buscas deste site e por uma lista inicial. Os ativos são verificados
        todo dia; os parados, toda semana ou todo mês. Os números mostram o que
        esses jogadores usam, e não o jogo inteiro.
      </dd>
      <dt>Nota (ordem padrão)</dt>
      <dd>
        De 0 a 99, compara as armas da janela: uma arma forte é muito usada{" "}
        <strong>e</strong> abate rápido. A nota soma o logaritmo do uso (cada
        vez que o uso dobra, ela sobe o mesmo tanto) com os kills por minuto
        acima ou abaixo da média de todas as armas; com poucos minutos, os kills
        por minuto contam como se a arma tivesse mais 5 horas na média. A melhor
        fica com 99 e a pior com 0, e o tier segue a escala do Dota 2: S a
        partir de 80, A de 61, B de 50, C de 35 e D abaixo. Só têm nota as
        armas com pelo menos {integer(data.minPlayers)} jogadores e{" "}
        {integer(data.minMinutes)} minutos na janela; as outras ficam no fim da
        tabela, sem nota.
      </dd>
      <dt>Alcance</dt>
      <dd>
        Como cada arma é usada: os kills sem mirar contam como curto alcance, e
        os kills mirando contam no alcance em que a arma rende, pelo alcance
        efetivo (a maior distância em que ela ainda abate com o mesmo número de
        tiros que de perto, nos dados do Sym.gg): curto até 15 m, médio de 15 a
        50 m, longo a partir de 50 m. O tempo de uso da arma se divide entre os
        alcances na mesma proporção. Nas abas de alcance, o uso é a parcela da
        arma no tempo de todas as armas naquele alcance, a nota usa a mesma
        conta da nota geral com esse uso, e só entram as armas com nota que
        têm pelo menos 20% do uso no alcance. O TTK é o da distância do
        alcance: 10, 35 ou 75 metros.
      </dd>
      <dt>Pick rate e uso</dt>
      <dd>
        Pick rate: a parcela dos jogadores da janela que usou a arma por pelo
        menos 3 minutos. Uso: a parcela do tempo com a arma equipada entre
        todas as armas.
      </dd>
      <dt>KPM, precisão e headshot</dt>
      <dd>
        Kills por minuto com a arma equipada, tiros acertados sobre disparados e
        kills com tiro na cabeça sobre kills, somando todos os modos de jogo.
        Valores impossíveis (mais tempo que a janela, mais acertos que tiros,
        mais de 6 kills por minuto) ficam de fora.
      </dd>
      <dt>RPM e TTK</dt>
      <dd>
        Atributos do Sym.gg
        {data.specsVersion ? ` (versão ${data.specsVersion})` : ""}: a cadência
        de tiro e o tempo para abater um soldado com vida cheia a 10 metros, com
        todos os tiros no corpo. Escopetas não têm TTK, porque o dano depende de
        quantos chumbos acertam.
      </dd>
    </dl>
  );
}

export default async function Battlefield6Page({
  params,
  searchParams,
}: Props) {
  // an older link with the filters in the query: to the path
  const legacy = legacyWeaponFilters(await searchParams);
  if (legacy) permanentRedirect(weaponsHref(legacy));
  const segments = (await params).filters ?? [];
  const filters = parseWeaponFilters(segments);
  if (!filters) notFound();
  // one address per page: the filters in their order
  const canonical = weaponsHref(filters);
  if (canonical !== ["/battlefield-6", ...segments].join("/")) {
    permanentRedirect(canonical);
  }
  const { window, range } = filters;
  const rangeInfo = RANGES.find((item) => item.value === range);
  const selected = WEAPON_TYPES.find((item) => item.value === filters.type);

  let data: Weapons;
  try {
    data = await getWeapons(window);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <>
        <h1>Battlefield 6</h1>
        <p className="notice">
          Não foi possível carregar as estatísticas agora. Tente de novo em
          alguns instantes.
        </p>
      </>
    );
  }

  const ofType = selected
    ? data.weapons.filter((weapon) => weapon.type === selected.type)
    : data.weapons;
  // a range tab: the weapons ranked in that range, by its score
  const weapons = range ? inRange(ofType, range) : ofType;
  const stats = [
    {
      label: "Período",
      value: windowName(window),
    },
    ...(rangeInfo
      ? [{ label: "Alcance", value: `${rangeInfo.label} (${rangeInfo.hint})` }]
      : []),
    { label: "Jogadores na amostra", value: integer(data.sample?.players ?? 0) },
    {
      label: window === DEFAULT_WINDOW ? "Jogadores com totais" : "Ativos na janela",
      value: integer(data.players),
    },
    {
      label: "Armas com nota",
      value: integer(weapons.filter((weapon) => weapon.score !== null).length),
    },
    {
      label: "Última coleta",
      value: data.lastCollectionAt ? dateTime(data.lastCollectionAt) : "–",
    },
  ];

  return (
    <>
      <h1>
        Battlefield 6
        {data.season ? ` · temporada ${data.season.number}` : ""}
      </h1>
      <p className="subtitle">
        As armas mais fortes do momento, pelo desempenho recente de uma amostra
        de jogadores.
      </p>
      <PlayerSearch />
      <Tabs window={window} type={selected?.value} range={range} />
      <TopWeapons weapons={weapons} window={window} />
      <h2 className="section-title">
        <ListOrdered className="title-icon" aria-hidden="true" />
        {selected ? selected.label : "Todas as armas"}
        {rangeInfo ? ` · alcance ${rangeInfo.label.toLowerCase()}` : ""}
      </h2>
      <div className="summary">
        {stats.map((stat) => (
          <div key={stat.label} className="stat">
            <div className="stat-label">{stat.label}</div>
            <div className="stat-value">{stat.value}</div>
          </div>
        ))}
      </div>
      {weapons.length > 0 ? (
        <WeaponTable
          key={`${window}-${range ?? "all"}-${selected?.value ?? "all"}`}
          weapons={weapons}
          window={window}
          range={range}
        />
      ) : (
        <p className="notice">
          {data.updatedAt && range
            ? "Nenhuma destas armas tem nota neste alcance na janela: pelo menos 20% do uso nele e amostra suficiente."
            : data.updatedAt
            ? "Nenhum jogador da amostra usou estas armas na janela."
            : data.lastCollectionAt && window !== DEFAULT_WINDOW
              ? `A amostra tem ${integer(data.sample?.players ?? 0)} jogadores, ${integer(data.sample?.checked ?? 0)} já verificados uma vez (a última coleta foi em ${dateTime(data.lastCollectionAt)}). A primeira verificação só registra o total de cada um: os números aparecem na seguinte, cerca de 24 horas depois, para quem tiver jogado nesse intervalo. Enquanto isso, a aba Base atual mostra os totais da amostra.`
              : "A primeira coleta ainda não aconteceu."}
        </p>
      )}
      <Legend data={data} />
    </>
  );
}
