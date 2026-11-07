import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ListOrdered, Trophy } from "lucide-react";
import { LinkPending } from "@/components/link-pending";
import { ApiError } from "@/lib/api";
import {
  getWeapons,
  parseWindow,
  typeLabel,
  WEAPON_TYPES,
  WINDOWS,
  type MetaWindow,
  type Weapon,
  type Weapons,
} from "@/lib/battlefield6";
import { dateTime, decimal, integer, percent } from "@/lib/format";
import { PlayerSearch } from "./player-search";
import { WeaponTable } from "./weapon-table";

export const metadata: Metadata = { title: "Armas" };

// cards: 3 columns and 2 rows; on a phone, 2 columns and 3 rows
const CARDS = 6;

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** "2026-10-13T12:00:00Z" -> "13/10/2026" */
const day = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(
    new Date(iso),
  );

/** The page with the window and the type: the defaults stay out of the URL */
const pageHref = (window: MetaWindow, type?: string) => {
  const params = new URLSearchParams();
  if (window !== "7d") params.set("window", window);
  if (type) params.set("type", type);
  const search = params.toString();
  return search ? `/battlefield-6?${search}` : "/battlefield-6";
};

function Tabs({ window, type }: { window: MetaWindow; type?: string }) {
  const types = [{ value: undefined, label: "Todas" }, ...WEAPON_TYPES];
  return (
    <>
      <nav className="role-tabs window-tabs" aria-label="Período">
        {WINDOWS.map((tab) => (
          <Link
            key={tab.value}
            href={pageHref(tab.value, type)}
            aria-selected={tab.value === window}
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
            href={pageHref(window, tab.value)}
            aria-selected={tab.value === type}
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

function TopWeapons({
  weapons,
  window,
}: {
  weapons: Weapon[];
  window: MetaWindow;
}) {
  const ranked = weapons.filter((weapon) => weapon.score !== null);
  if (ranked.length === 0) return null;
  const query = window === "7d" ? "" : `?window=${window}`;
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
            href={`/battlefield-6/weapons/${weapon.slug}${query}`}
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
        O que os jogadores da amostra fizeram{" "}
        {data.window === "24h" ? "nas últimas 24 horas" : "nos últimos 7 dias"}
        {data.season ? `, sem passar do início da temporada ${data.season.number} (${day(data.season.startedAt)})` : ""}
        . Cada jogador é verificado de tempos em tempos, e os números são a
        diferença entre duas verificações: o desempenho recente, e não o
        acumulado da conta. Um jogador verificado só uma vez por semana não
        entra na janela de 24 horas, porque não dá para saber o que ele fez
        nesse dia.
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

export default async function Battlefield6Page({ searchParams }: Props) {
  const params = await searchParams;
  const window = parseWindow(params.window);
  const rawType = Array.isArray(params.type) ? params.type[0] : params.type;
  const selected = WEAPON_TYPES.find((item) => item.value === rawType);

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

  const weapons = selected
    ? data.weapons.filter((weapon) => weapon.type === selected.type)
    : data.weapons;
  const stats = [
    {
      label: "Período",
      value: window === "24h" ? "Últimas 24 h" : "Últimos 7 dias",
    },
    { label: "Jogadores ativos", value: integer(data.players) },
    {
      label: "Armas com nota",
      value: integer(weapons.filter((weapon) => weapon.score !== null).length),
    },
    {
      label: "Atualizado",
      value: data.updatedAt ? dateTime(data.updatedAt) : "–",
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
      <Tabs window={window} type={selected?.value} />
      <TopWeapons weapons={weapons} window={window} />
      <h2 className="section-title">
        <ListOrdered className="title-icon" aria-hidden="true" />
        {selected ? selected.label : "Todas as armas"}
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
          key={`${window}-${selected?.value ?? "all"}`}
          weapons={weapons}
          window={window}
        />
      ) : (
        <p className="notice">
          {data.updatedAt
            ? "Nenhum jogador da amostra usou estas armas na janela."
            : data.season
              ? "Ainda não há variações na janela: cada jogador precisa ser verificado duas vezes, com partidas entre as verificações."
              : "A primeira coleta ainda não aconteceu."}
        </p>
      )}
      <Legend data={data} />
    </>
  );
}
