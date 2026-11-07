import type { Metadata } from "next";
import {
  ApiError,
  getMeta,
  getMetaHeroes,
  getRoles,
  type Meta,
  type MetaHeroes,
  type Roles,
  type Source,
} from "@/lib/api";
import { parseFilters, type Filters } from "@/lib/filters";
import {
  bracketLabel,
  dateTime,
  integer,
  periodLabel,
} from "@/lib/format";
import { HeroTable } from "./hero-table";
import { TopRoles } from "./top-roles";

export const metadata: Metadata = { title: "Meta" };

function Summary({
  meta,
  data,
  source,
}: {
  meta: Meta | null;
  data: MetaHeroes;
  source: Source | undefined;
}) {
  const stats = [
    { label: "Patch", value: data.patch?.name ?? "–" },
    {
      label: "Período",
      value: periodLabel(source, data.publicWindowHours, data.patch?.name),
    },
    { label: "Partidas no filtro", value: integer(data.matches) },
    { label: "Heróis exibidos", value: integer(data.heroes.length) },
    {
      label: "Atualizado em",
      value: meta ? dateTime(meta.updatedAt) : "–",
    },
  ];
  return (
    <div className="summary">
      {stats.map((stat) => (
        <div key={stat.label} className="stat">
          <div className="stat-label">{stat.label}</div>
          <div className="stat-value">{stat.value}</div>
        </div>
      ))}
    </div>
  );
}

const ROLE_NAMES = ["Carry", "Mid", "Offlane", "Support", "Hard Support"];

/**
 * The table below follows the role chosen in the tabs (STRATZ data), with
 * the same columns of all roles: the durations, which STRATZ does not have by
 * role, come from all the matches of the hero (OpenDota)
 */
function RoleSection({
  filters,
  roles,
  allRoles,
}: {
  filters: Filters;
  roles: Roles;
  allRoles: MetaHeroes;
}) {
  const durations = new Map(
    allRoles.heroes.map((hero) => [hero.id, hero.durations]),
  );
  const heroes = roles.heroes
    .filter((hero) => hero.matches >= filters.minMatches)
    .map((hero) => ({ ...hero, durations: durations.get(hero.id) ?? null }));
  const stats = [
    { label: "Função", value: ROLE_NAMES[(filters.role ?? 1) - 1] },
    { label: "Período (STRATZ)", value: "Últimas 24 h" },
    { label: "Partidas na função", value: integer(roles.matches) },
    { label: "Heróis exibidos", value: integer(heroes.length) },
  ];
  return (
    <>
      <h2 className="section-title">Heróis da função</h2>
      <div className="summary">
        {stats.map((stat) => (
          <div key={stat.label} className="stat">
            <div className="stat-label">{stat.label}</div>
            <div className="stat-value">{stat.value}</div>
          </div>
        ))}
      </div>
      {heroes.length > 0 ? (
        // a new role or rank starts again at the first page
        <HeroTable
          key={`${filters.role}-${filters.bracket}`}
          heroes={heroes}
        />
      ) : (
        <>
          <p className="notice">
            Ainda não há partidas nesta função.
          </p>
        </>
      )}
      <p className="hint">
        Dados do STRATZ: partidas ranqueadas {bracketLabel(filters.bracket)} das
        últimas 24 horas completas em que o herói jogou nesta função, com todos
        os heróis; a nota compara os heróis da função (o melhor fica com 99), e
        as amostras pequenas pesam menos. O
        STRATZ não informa a duração por função, então as colunas de duração
        mostram o herói em todas as funções (OpenDota, últimas 24 h).
      </p>
    </>
  );
}

function Legend({ draftMatches }: { draftMatches: number }) {
  return (
    <dl className="legend">
      <dt>Nota (ordem padrão)</dt>
      <dd>
        De 0 a 99, na escala da nota do Dota2ProTracker, que combina
        desempenho e prioridade no draft: cada ponto de win rate acima de 50%
        vale cerca de 6 pontos, e a contestação soma mais quanto maior, mas cada
        ponto dela vale menos quanto mais alta ela já está. Em amostras
        pequenas, a win rate conta como se o herói tivesse mais 1.000 partidas
        com 50%, para não chegar ao topo por acaso. O tier vem da nota: S a
        partir de 80, A de 61, B de 50, C de 35 e D abaixo.
      </dd>
      <dt>Ordenação</dt>
      <dd>
        Clique no título de uma coluna para ordenar do maior para o menor; o
        segundo clique ordena do menor para o maior, e o terceiro tira a coluna
        da ordenação. Clicando em mais colunas, elas desempatam na ordem dos
        cliques (o número ao lado da seta). Sem colunas, vale a ordem padrão,
        pela nota.
      </dd>
      <dt>Pick rate</dt>
      <dd>Parcela das partidas do filtro em que o herói foi escolhido.</dd>
      <dt>Contestação</dt>
      <dd>
        Parcela das partidas em que o herói foi escolhido ou banido: a
        prioridade dele no draft. A taxa de banimento vem das{" "}
        {integer(draftMatches)} partidas do filtro com os detalhes já buscados,
        as únicas que trazem o draft; com menos de 50 delas, a amostra é pequena
        demais, e a contestação usa só a pick rate. Nas abas de função, os
        banimentos entram na parcela das escolhas do herói naquela função.
      </dd>
      <dt>Win rate por duração</dt>
      <dd>
        Mostra em que fase o herói rende mais: heróis que vencem cedo caem nas
        partidas longas, e os de fim de jogo crescem nelas. Passe o mouse para
        ver o número de partidas.
      </dd>
      <dt>Período</dt>
      <dd>
        As partidas públicas das últimas 24 horas, o meta do momento. Os dados
        por função vêm do STRATZ, somando as últimas 24 horas completas (a hora
        em andamento fica de fora).
      </dd>
      <dt>Rank</dt>
      <dd>
        Só partidas Immortal, como a aba &quot;Pubs 7000+ MMR&quot; do
        Dota2ProTracker. O OpenDota limita o rank médio da partida a 75 (Divine
        5), então as partidas públicas são as de média 75 ou mais (Divine 5 e
        Immortal), o mais perto do alto MMR que ele informa; nos dados por
        função, do STRATZ, é o Immortal de fato.
      </dd>
    </dl>
  );
}

export default async function MetaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = parseFilters(await searchParams);

  let meta: Meta | null;
  let data: MetaHeroes;
  let roles: Roles | null;
  let byRole: Roles[] | null;
  try {
    [meta, data, roles, byRole] = await Promise.all([
      getMeta(),
      getMetaHeroes({
        source: filters.source,
        bracket: filters.bracket,
        minMatches: filters.minMatches,
      }),
      // STRATZ covers ranked public matches only
      filters.source === "pro"
        ? null
        : getRoles({ position: filters.role, bracket: filters.bracket }),
      // "Todas": the best hero of each role in the top heroes
      filters.role
        ? null
        : Promise.all(
            ([1, 2, 3, 4, 5] as const).map((position) =>
              getRoles({ position, bracket: filters.bracket }),
            ),
          ),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <>
        <h1>Meta</h1>
        <p className="notice">
          Não foi possível carregar as estatísticas agora. Tente de novo em
          alguns instantes.
        </p>
      </>
    );
  }

  return (
    <>
      <h1>Meta{data.patch ? ` · patch ${data.patch.name}` : ""}</h1>
      <p className="subtitle">
        Os heróis mais fortes do patch atual, em partidas públicas de alto rank
        das últimas 24 horas.
      </p>
      {filters.source !== "pro" && (
        <TopRoles
          filters={filters}
          roles={roles}
          byRole={byRole}
          allHeroes={data}
        />
      )}
      {filters.role && roles?.available ? (
        <RoleSection filters={filters} roles={roles} allRoles={data} />
      ) : (
        <>
          <h2 className="section-title">Todos os heróis</h2>
          <Summary meta={meta} data={data} source={filters.source} />
          {data.heroes.length > 0 ? (
            <HeroTable
              key={`all-${filters.bracket}`}
              heroes={data.heroes}
            />
          ) : (
            <>
              <p className="notice">Ainda não há partidas para este rank.</p>
            </>
          )}
        </>
      )}
      <Legend draftMatches={data.draftMatches} />
    </>
  );
}
