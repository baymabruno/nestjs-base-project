import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { notFound, permanentRedirect } from "next/navigation";
import { AbilitiesCard, TalentsCard } from "../abilities";
import { BuildItems } from "../build-items";
import { Combats } from "../combats";
import { HeroBanner } from "../hero-banner";
import { visibleRoles } from "../roles";
import { ApiError } from "@/lib/api";
import {
  getHeroAbilities,
  getHeroList,
  getHeroMatchups,
  getHeroRoleItems,
  getHeroRoles,
  getMetaHeroes,
} from "@/games/dota2/api";
import { PeriodTabs } from "@/games/dota2/components/period-tabs";
import {
  filterHref,
  legacyFilters,
  parseFilters,
} from "@/games/dota2/filters";
import {
  bracketLabel,
  heroImage,
  heroSlug,
  periodDays,
  roleName as nameOfRole,
  rolePeriodShort,
} from "@/games/dota2/format";

const ATTRIBUTES: Record<string, string> = {
  str: "Força",
  agi: "Agilidade",
  int: "Inteligência",
  all: "Universal",
};

type Props = {
  /** the hero, then its role and the period: /dota2/heroes/pudge/support/7d */
  params: Promise<{ slug: string; filters?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function findHero(slug: string) {
  const heroes = await getHeroList();
  return heroes.find((hero) => heroSlug(hero.name) === slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  try {
    const hero = await findHero(slug);
    return { title: hero?.localizedName ?? "Herói" };
  } catch {
    return { title: "Herói" };
  }
}

export default async function HeroPage({ params, searchParams }: Props) {
  const { slug, filters: segments } = await params;
  const path = `/dota2/heroes/${slug}`;
  // an older link with the filters in the query: to the path
  const legacy = legacyFilters(await searchParams);
  if (legacy) permanentRedirect(filterHref(path, legacy, {}));
  const filters = parseFilters(segments);
  if (!filters) notFound();
  // one address per page: the filters in their order
  const canonical = filterHref(path, filters, {});
  if (canonical !== [path, ...(segments ?? [])].join("/")) {
    permanentRedirect(canonical);
  }
  const { source, bracket, minMatches } = filters;

  let data;
  try {
    const listed = await findHero(slug);
    if (!listed) notFound();
    const [meta, matchups, roles] = await Promise.all([
      getMetaHeroes({ source, bracket, minMatches: 1 }),
      getHeroMatchups(listed.id, source, minMatches),
      getHeroRoles(listed.id, bracket, filters.period),
    ]);
    // the role in the URL; without one, the most played role of the hero
    const role = filters.role ?? roles.mostPlayed ?? undefined;
    const [abilities, roleItems] = await Promise.all([
      // the builds use every source: public matches are rarely parsed
      getHeroAbilities(listed.id, undefined, role),
      // every item: the items card has no minimum cost
      role ? getHeroRoleItems(listed.id, role, 0) : null,
    ]);
    data = {
      listed,
      meta,
      matchups,
      abilities,
      roles,
      roleItems,
      role,
    };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <p className="notice">
        Não foi possível carregar este herói agora. Tente de novo em alguns
        instantes.
      </p>
    );
  }
  const { listed, meta, matchups, abilities, roles, roleItems, role } = data;
  const hero = meta.heroes.find((other) => other.id === listed.id);
  const selected = roles.positions.find((other) => other.position === role);
  const roleName = role && nameOfRole(role);
  const days = periodDays(roles.from, roles.day);

  return (
    <>
      <p className="breadcrumb">
        {/* back with the period and the role of this page */}
        <Link href={filterHref("/dota2/meta", filters, {})}>
          Meta
          <LinkPending />
        </Link>{" "}
        / {listed.localizedName}
      </p>
      <PeriodTabs path={path} filters={filters} />
      {selected && roleItems && (
        <nav className="section-nav" aria-label="Seções">
          <a href="#visao-geral">Visão geral</a>
          <a href="#itens">Itens</a>
          <a href="#habilidades">Habilidades</a>
          <a href="#talentos">Talentos</a>
        </nav>
      )}
      {roles.available && role ? (
        <HeroBanner
            name={listed.name}
            localizedName={listed.localizedName}
            subtitle={
              hero
                ? `${ATTRIBUTES[hero.primaryAttr] ?? hero.primaryAttr} · ${hero.roles.join(", ")}`
                : null
            }
            roles={visibleRoles(roles, role).map((option) => ({
              role: option,
              href: filterHref(path, filters, { role: option.position }),
              current: option.position === role,
            }))}
            role={selected}
            durations={hero?.durations ?? null}
            combats={
              <Combats
                heroWinRate={matchups.hero.winRate}
                enemies={matchups.enemies}
                allies={matchups.allies}
                // the period goes to the other heroes; their role is theirs
                linkSuffix={filterHref("", { ...filters, role: undefined }, {})}
              />
            }
            period={`${rolePeriodShort(roles.period)}${days ? ` (${days})` : ""} · ${bracketLabel(filters.bracket)}${roles.includesPreviousPatch ? "*" : ""}`}
            periodDetail={
              roles.includesPreviousPatch
                ? "* O período inclui dias do patch anterior"
                : undefined
            }
          />
      ) : (
        <div className="hero-header">
          <Image
            unoptimized
            src={heroImage(listed.name)}
            alt=""
            width={128}
            height={72}
            priority
          />
          <div>
            <h1>{listed.localizedName}</h1>
            {hero && (
              <p className="subtitle">
                {ATTRIBUTES[hero.primaryAttr] ?? hero.primaryAttr} ·{" "}
                {hero.roles.join(", ")}
              </p>
            )}
          </div>
        </div>
      )}
      {!selected || !roleItems ? (
        <p className="notice">Ainda não há dados por função deste herói.</p>
      ) : (
        <>
          <BuildItems
            startingItems={roleItems.startingItems}
            timings={roleItems.timings.filter(
              (item) => item.matches >= minMatches,
            )}
            roleName={roleName ?? ""}
          />
          <div className="grid-2">
            <AbilitiesCard data={abilities} />
            <TalentsCard data={abilities} roleName={roleName} />
          </div>
        </>
      )}
    </>
  );
}
