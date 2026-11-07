import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { notFound } from "next/navigation";
import { AbilitiesCard, TalentsCard } from "./abilities";
import { BuildItems } from "./build-items";
import { Combats } from "./combats";
import { HeroBanner } from "./hero-banner";
import { ROLE_NAMES, RolesBar } from "./roles-bar";
import {
  ApiError,
  getHeroAbilities,
  getHeroList,
  getHeroMatchups,
  getHeroRoleItems,
  getHeroRoles,
  getMetaHeroes,
} from "@/lib/api";
import { parseFilters } from "@/lib/filters";
import { bracketLabel, heroImage, heroSlug } from "@/lib/format";

const ATTRIBUTES: Record<string, string> = {
  str: "Força",
  agi: "Agilidade",
  int: "Inteligência",
  all: "Universal",
};

type Props = {
  params: Promise<{ slug: string }>;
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

// ---- sections ----

// ---- page ----

export default async function HeroPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const filters = parseFilters(await searchParams);
  const { source, bracket, minMatches } = filters;
  const path = `/heroes/${slug}`;

  let data;
  try {
    const listed = await findHero(slug);
    if (!listed) notFound();
    const [meta, matchups, roles] = await Promise.all([
      getMetaHeroes({ source, bracket, minMatches: 1 }),
      getHeroMatchups(listed.id, source, minMatches),
      getHeroRoles(listed.id, bracket),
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
  const roleName = role && ROLE_NAMES[role - 1];

  return (
    <>
      <p className="breadcrumb">
        <Link href="/meta">
          Meta
          <LinkPending />
        </Link>{" "}
        / {listed.localizedName}
      </p>
      {roles.available && role ? (
        <>
          <HeroBanner
            name={listed.name}
            localizedName={listed.localizedName}
            subtitle={
              hero
                ? `${ATTRIBUTES[hero.primaryAttr] ?? hero.primaryAttr} · ${hero.roles.join(", ")}`
                : null
            }
            roleName={roleName ?? ""}
            role={selected}
            durations={hero?.durations ?? null}
            period={`Últimas 24 h · ${bracketLabel(filters.bracket)}`}
          />
          <RolesBar
            roles={roles}
            path={path}
            filters={filters}
            selected={role}
          />
        </>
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

      {selected && (
        <>
          <p className="hint">
            {roleName}, últimas 24 horas (STRATZ). O resumo, os talentos e os
            itens são da função; builds e confrontos juntam todas as funções,
            porque o OpenDota não informa a função do jogador.
          </p>
        </>
      )}
      {!selected || !roleItems ? (
        <p className="notice">Ainda não há dados por função deste herói.</p>
      ) : (
        <>
          <div className="grid-2">
            <AbilitiesCard data={abilities} />
            <TalentsCard data={abilities} roleName={roleName} />
          </div>
          <BuildItems
            startingItems={roleItems.startingItems}
            timings={roleItems.timings.filter(
              (item) => item.matches >= minMatches,
            )}
            roleName={roleName ?? ""}
          />
          <Combats
            heroWinRate={matchups.hero.winRate}
            enemies={matchups.enemies}
            allies={matchups.allies}
          />
        </>
      )}
    </>
  );
}
