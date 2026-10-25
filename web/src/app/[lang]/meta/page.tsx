import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";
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
import { FilterBar } from "@/components/filters";
import { isLocale, type Locale } from "@/i18n/config";
import { fill, getDictionary, type Dictionary } from "@/i18n/dictionaries";
import { alternates } from "@/i18n/metadata";
import { parseFilters, type Filters } from "@/lib/filters";
import { bracketLabel, getFormat, periodLabel } from "@/lib/format";
import { HeroTable } from "./hero-table";
import { TopRoles } from "./top-roles";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/meta">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: "Meta",
    alternates: isLocale(lang) ? alternates(lang, "/meta") : undefined,
  };
}

function Summary({
  lang,
  meta,
  data,
  source,
}: {
  lang: Locale;
  meta: Meta | null;
  data: MetaHeroes;
  source: Source | undefined;
}) {
  const dictionary = getDictionary(lang);
  const t = dictionary.meta;
  const { integer, dateTime } = getFormat(lang);
  const stats = [
    { label: "Patch", value: data.patch?.name ?? "–" },
    {
      label: t.period,
      value: periodLabel(
        dictionary.format,
        source,
        data.publicWindowHours,
        data.patch?.name,
      ),
    },
    { label: t.filterMatches, value: integer(data.matches) },
    { label: t.heroesShown, value: integer(data.heroes.length) },
    {
      label: t.updatedAt,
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
  lang,
  filters,
  roles,
  allRoles,
}: {
  lang: Locale;
  filters: Filters;
  roles: Roles;
  allRoles: MetaHeroes;
}) {
  const dictionary = getDictionary(lang);
  const t = dictionary.meta;
  const { integer, shortDay } = getFormat(lang);
  const path = `/${lang}/meta`;
  const durations = new Map(
    allRoles.heroes.map((hero) => [hero.id, hero.durations]),
  );
  const heroes = roles.heroes
    .filter((hero) => hero.matches >= filters.minMatches)
    .map((hero) => ({ ...hero, durations: durations.get(hero.id) ?? null }));
  const stats = [
    { label: t.role, value: ROLE_NAMES[(filters.role ?? 1) - 1] },
    { label: t.stratzDay, value: roles.day ? shortDay(roles.day) : "–" },
    { label: t.roleMatches, value: integer(roles.matches) },
    { label: t.heroesShown, value: integer(heroes.length) },
  ];
  return (
    <>
      <h2 className="section-title">{t.roleHeroes}</h2>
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
          lang={lang}
          t={dictionary.table}
          matchesLabel={dictionary.format.matches}
          heroes={heroes}
          filters={<FilterBar lang={lang} path={path} filters={filters} />}
        />
      ) : (
        <>
          {/* without the table, the rank filter stays, to choose another */}
          <FilterBar lang={lang} path={path} filters={filters} />
          <p className="notice">{t.noRoleMatches}</p>
        </>
      )}
      <p className="hint">
        {fill(t.roleHint, {
          bracket: bracketLabel(dictionary.format, filters.bracket),
        })}
      </p>
    </>
  );
}

function Legend({ t, draftMatches }: { t: Dictionary["meta"]["legend"]; draftMatches: string }) {
  const entries: [string, string][] = [
    [t.score, t.scoreText],
    [t.sorting, t.sortingText],
    [t.pickRate, t.pickRateText],
    [t.contest, fill(t.contestText, { draftMatches })],
    [t.durations, t.durationsText],
    [t.period, t.periodText],
    [t.rank, t.rankText],
  ];
  return (
    <dl className="legend">
      {entries.map(([term, text]) => (
        <Fragment key={term}>
          <dt>{term}</dt>
          <dd>{text}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export default async function MetaPage({
  params,
  searchParams,
}: PageProps<"/[lang]/meta">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dictionary = getDictionary(lang);
  const t = dictionary.meta;
  const filters = parseFilters(await searchParams);
  const path = `/${lang}/meta`;

  let meta: Meta | null;
  let data: MetaHeroes;
  let roles: Roles | null;
  try {
    [meta, data, roles] = await Promise.all([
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
    ]);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <>
        <h1>Meta</h1>
        <p className="notice">{t.loadError}</p>
      </>
    );
  }

  return (
    <>
      <h1>Meta{data.patch ? ` · patch ${data.patch.name}` : ""}</h1>
      <p className="subtitle">{t.subtitle}</p>
      {filters.source !== "pro" && (
        <TopRoles lang={lang} filters={filters} roles={roles} />
      )}
      {filters.role && roles?.available ? (
        <RoleSection
          lang={lang}
          filters={filters}
          roles={roles}
          allRoles={data}
        />
      ) : (
        <>
          <h2 className="section-title">{t.allHeroes}</h2>
          <Summary
            lang={lang}
            meta={meta}
            data={data}
            source={filters.source}
          />
          {data.heroes.length > 0 ? (
            <HeroTable
              key={`all-${filters.bracket}`}
              lang={lang}
              t={dictionary.table}
              matchesLabel={dictionary.format.matches}
              heroes={data.heroes}
              filters={<FilterBar lang={lang} path={path} filters={filters} />}
            />
          ) : (
            <>
              <FilterBar lang={lang} path={path} filters={filters} />
              <p className="notice">{t.noMatches}</p>
            </>
          )}
        </>
      )}
      <Legend
        t={t.legend}
        draftMatches={getFormat(lang).integer(data.draftMatches)}
      />
    </>
  );
}
