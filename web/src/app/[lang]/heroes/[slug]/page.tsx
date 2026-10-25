import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { FilterBar } from "@/components/filters";
import { isLocale, type Locale } from "@/i18n/config";
import { fill, getDictionary, type Dictionary } from "@/i18n/dictionaries";
import { alternates } from "@/i18n/metadata";
import { AbilitiesSection } from "./abilities";
import { ROLE_NAMES, RolesBar } from "./roles-bar";
import {
  ApiError,
  getHeroAbilities,
  getHeroItems,
  getHeroItemTimings,
  getHeroList,
  getHeroMatchups,
  getHeroRoleItems,
  getHeroRoles,
  getMetaHeroes,
  type DurationStats,
  type HeroItem,
  type HeroRole,
  type Matchup,
  type MetaHero,
  type RoleItem,
  type RoleTimedItem,
  type TimedItem,
} from "@/lib/api";
import { parseFilters } from "@/lib/filters";
import {
  gameTime,
  getFormat,
  heroImage,
  heroSlug,
  itemImage,
  periodLabel,
  POINTS,
  scoreLabel,
  type Format,
} from "@/lib/format";

type Texts = Dictionary["hero"];

const MATCHUPS_SHOWN = 8;
// items shown in each card
const ITEMS_SHOWN = 12;

/**
 * The most used final items (complete, not components or consumables), from
 * the earliest average purchase to the latest (unknown time last)
 */
function finalItemsByTime<T extends { isFinal: boolean }>(
  items: T[],
  time: (item: T) => number | null,
): T[] {
  return items
    .filter((item) => item.isFinal)
    .slice(0, ITEMS_SHOWN)
    .sort((a, b) => (time(a) ?? Infinity) - (time(b) ?? Infinity));
}
type Props = PageProps<"/[lang]/heroes/[slug]">;

async function findHero(slug: string) {
  const heroes = await getHeroList();
  return heroes.find((hero) => heroSlug(hero.name) === slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isLocale(lang)) return {};
  const fallback = getDictionary(lang).hero.fallbackTitle;
  const links = alternates(lang, `/heroes/${slug}`);
  try {
    const hero = await findHero(slug);
    return { title: hero?.localizedName ?? fallback, alternates: links };
  } catch {
    return { title: fallback, alternates: links };
  }
}

// ---- sections ----

function Stats({ stats }: { stats: { label: string; value: ReactNode }[] }) {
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

/** The hero in all the matches of the filter (OpenDota) */
function Summary({
  t,
  rankOf,
  format: { integer, percent },
  hero,
  rank,
  total,
}: {
  t: Texts;
  /** "{rank}º de {total}" */
  rankOf: string;
  format: Format;
  hero: MetaHero;
  /** 0: below the minimum sample */
  rank: number;
  total: number;
}) {
  return (
    <Stats
      stats={[
        { label: t.matches, value: integer(hero.matches) },
        { label: "Win rate", value: percent(hero.winRate) },
        { label: t.adjustedWinRate, value: percent(hero.winRateLow) },
        { label: "Pick rate", value: percent(hero.pickRate) },
        {
          label: t.metaRank,
          value: rank > 0 ? fill(rankOf, { rank, total }) : t.belowSample,
        },
      ]}
    />
  );
}

/** The hero in the selected role (STRATZ, latest day) */
function RoleSummary({
  t,
  rankOf,
  format: { integer, percent },
  role,
}: {
  t: Texts;
  rankOf: string;
  format: Format;
  role: HeroRole;
}) {
  return (
    <Stats
      stats={[
        { label: t.role, value: ROLE_NAMES[role.position - 1] },
        { label: t.matches, value: integer(role.matches) },
        { label: "Win rate", value: percent(role.winRate) },
        { label: t.adjustedWinRate, value: percent(role.winRateLow) },
        { label: "Pick rate", value: percent(role.pickRate) },
        {
          label: t.roleRank,
          value: role.rank
            ? fill(rankOf, { rank: role.rank, total: role.rankedHeroes })
            : "–",
        },
        {
          label: t.score,
          value:
            role.score === null ? (
              "–"
            ) : (
              <span className="role-score">
                <span className={`tier tier-${role.tier}`}>{role.tier}</span>
                <strong>{scoreLabel(role.score)}</strong>
                <small>/100</small>
              </span>
            ),
        },
      ]}
    />
  );
}

const rateClass = (rate: number | null) =>
  rate === null ? "muted" : rate >= 0.53 ? "good" : rate <= 0.47 ? "bad" : "";

function Durations({
  t,
  matchesLabel,
  format: { integer, percent },
  hero,
}: {
  t: Texts;
  /** "{count} partidas" */
  matchesLabel: string;
  format: Format;
  hero: MetaHero;
}) {
  const rows: [string, DurationStats][] = [
    [t.upTo35, hero.durations.short],
    [t.from35to50, hero.durations.medium],
    [t.over50, hero.durations.long],
  ];
  return (
    <div className="card">
      <h2>{t.durations}</h2>
      <table className="compact">
        <tbody>
          {rows.map(([label, stats]) => (
            <tr key={label}>
              <td className="text-left">{label}</td>
              <td className={rateClass(stats.winRate)}>
                {percent(stats.winRate)}
              </td>
              <td className="muted">
                {fill(matchesLabel, { count: integer(stats.matches) })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ItemName({
  name,
  displayName,
}: {
  name: string;
  displayName: string | null;
}) {
  return (
    <span className="item-cell">
      <Image src={itemImage(name)} alt="" width={33} height={24} />
      {displayName ?? name}
    </span>
  );
}

// matches may be missing in a cached answer of an older API version
function FinalItems({
  t,
  matchesLabel,
  format: { integer, percent },
  items,
  matches,
}: {
  t: Texts;
  matchesLabel: string;
  format: Format;
  items: HeroItem[];
  matches?: number;
}) {
  return (
    <div className="card">
      <h2>{t.finalItems}</h2>
      <p className="hint">
        {fill(t.finalItemsHint, {
          shown: ITEMS_SHOWN,
          matches: matches ? integer(matches) : "–",
        })}
      </p>
      {items.length === 0 ? (
        <p className="muted">{t.noItems}</p>
      ) : (
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th className="text-left">{t.item}</th>
                <th>{t.usage}</th>
                <th>Win rate</th>
                <th title={t.purchaseTitle}>{t.purchase}</th>
              </tr>
            </thead>
            <tbody>
              {finalItemsByTime(items, (item) => item.avgPurchaseTime).map((item) => (
                <tr key={item.id}>
                  <td className="text-left">
                    <ItemName name={item.name} displayName={item.displayName} />
                  </td>
                  <td title={fill(matchesLabel, { count: integer(item.matches) })}>
                    {percent(matches ? item.matches / matches : null)}
                  </td>
                  <td className={rateClass(item.winRate)}>
                    {percent(item.winRate)}
                  </td>
                  <td className="muted">
                    {item.avgPurchaseTime === null
                      ? "–"
                      : gameTime(item.avgPurchaseTime)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Items of the hero in the selected role: the first purchases (STRATZ) */
function RoleItems({
  t,
  format: { integer, percent },
  items,
  roleName,
}: {
  t: Texts;
  format: Format;
  items: RoleTimedItem[];
  roleName: string;
}) {
  return (
    <div className="card">
      <h2>{t.items}</h2>
      <p className="hint">
        {fill(t.roleItemsHint, { shown: ITEMS_SHOWN, role: roleName })}
      </p>
      {items.length === 0 ? (
        <p className="muted">{t.noRoleItems}</p>
      ) : (
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th className="text-left">{t.item}</th>
                <th>{t.purchases}</th>
                <th>Win rate</th>
                <th title={t.firstPurchaseTitle}>{t.purchase}</th>
              </tr>
            </thead>
            <tbody>
              {finalItemsByTime(items, (item) => item.avgTime).map((item) => (
                <tr key={item.id}>
                  <td className="text-left">
                    <ItemName name={item.name} displayName={item.displayName} />
                  </td>
                  <td>{integer(item.matches)}</td>
                  <td className={rateClass(item.winRate)}>
                    {percent(item.winRate)}
                  </td>
                  <td className="muted">{gameTime(item.avgTime)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// items bought before the horn in most matches
const isStartingItem = (item: TimedItem) =>
  (item.timings.find((timing) => timing.bucket === 0)?.matches ?? 0) /
    item.matches >=
  0.5;

function StartingItems({
  t,
  percent,
  items,
}: {
  t: Texts;
  percent: Format["percent"];
  items: TimedItem[];
}) {
  const starting = items.filter(isStartingItem).slice(0, 8);
  return (
    <div className="card">
      <h2>{t.startingItems}</h2>
      {starting.length === 0 ? (
        <p className="muted">{t.noPurchaseOrder}</p>
      ) : (
        <ul className="item-list">
          {starting.map((item) => (
            <li key={item.id}>
              <ItemName name={item.name} displayName={item.displayName} />
              <span className="muted">{percent(item.purchaseRate)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Starting items of the hero in the selected role (STRATZ) */
function RoleStartingItems({
  t,
  matchesLabel,
  format: { integer, percent },
  items,
}: {
  t: Texts;
  matchesLabel: string;
  format: Format;
  items: RoleItem[];
}) {
  return (
    <div className="card">
      <h2>{t.startingItems}</h2>
      <p className="hint">{t.roleStartingHint}</p>
      {items.length === 0 ? (
        <p className="muted">{t.noRoleItems}</p>
      ) : (
        <ul className="item-list">
          {items.slice(0, 8).map((item) => (
            <li
              key={item.id}
              title={fill(matchesLabel, { count: integer(item.matches) })}
            >
              <ItemName name={item.name} displayName={item.displayName} />
              <span className={rateClass(item.winRate)}>
                {percent(item.winRate)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const timingLabel = (start: string, from: number | null, to: number | null) =>
  from === null ? start : to === null ? `${from}+` : `${from}–${to}`;

interface TimingRow {
  id: number;
  name: string;
  displayName: string | null;
  matches: number;
  avgTime: number;
  timings: {
    fromMinute: number | null;
    toMinute: number | null;
    matches: number;
    winRate: number;
  }[];
}

function Timings({
  t,
  format: { integer, percent },
  items,
  hint,
}: {
  t: Texts;
  format: Format;
  items: TimingRow[];
  hint: ReactNode;
}) {
  const core = items.slice(0, 10);
  return (
    <div className="card">
      <h2>{t.timings}</h2>
      <p className="hint">{hint}</p>
      {core.length === 0 ? (
        <p className="muted">{t.noPurchaseOrder}</p>
      ) : (
        <div className="table-wrap">
          <table className="compact">
            <thead>
              <tr>
                <th className="text-left">{t.item}</th>
                <th>{t.purchases}</th>
                <th>{t.average}</th>
                <th className="text-left">{t.timingWinRate}</th>
              </tr>
            </thead>
            <tbody>
              {core.map((item) => (
                <tr key={item.id}>
                  <td className="text-left">
                    <ItemName name={item.name} displayName={item.displayName} />
                  </td>
                  <td>{integer(item.matches)}</td>
                  <td className="muted">{gameTime(item.avgTime)}</td>
                  <td className="text-left">
                    <div className="timings">
                      {item.timings.map((timing) => (
                        <span
                          key={timing.fromMinute ?? -1}
                          className={`timing ${rateClass(timing.winRate)}`}
                          title={fill(t.timingTitle, {
                            time: timingLabel(t.start, timing.fromMinute, timing.toMinute),
                            winRate: percent(timing.winRate),
                            matches: integer(timing.matches),
                          })}
                        >
                          <small>
                            {timingLabel(t.start, timing.fromMinute, timing.toMinute)}
                          </small>
                          {percent(timing.winRate, 0)}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function MatchupList({
  lang,
  t,
  format: { integer, percent, points },
  title,
  hint,
  matchups,
}: {
  lang: Locale;
  t: Texts;
  format: Format;
  title: string;
  hint: string;
  matchups: Matchup[];
}) {
  return (
    <div className="card">
      <h2>{title}</h2>
      <p className="hint">{hint}</p>
      {matchups.length === 0 ? (
        <p className="muted">{t.insufficientSample}</p>
      ) : (
        <ul className="matchup-list">
          {matchups.map((matchup) => (
            <li key={matchup.id}>
              <Link
                href={`/${lang}/heroes/${heroSlug(matchup.name)}`}
                className="hero-cell"
              >
                <Image
                  src={heroImage(matchup.name)}
                  alt=""
                  width={40}
                  height={22}
                />
                {matchup.localizedName}
              </Link>
              <span className={rateClass(matchup.winRate)}>
                {percent(matchup.winRate)}
              </span>
              <span
                className={
                  matchup.delta > 0
                    ? "good"
                    : matchup.delta < 0
                      ? "bad"
                      : "muted"
                }
                title={t.deltaTitle}
              >
                {points(matchup.delta)}
              </span>
              <span className="muted">{integer(matchup.matches)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- page ----

export default async function HeroPage({ params, searchParams }: Props) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const dictionary = getDictionary(lang);
  const t = dictionary.hero;
  const format = getFormat(lang);
  const { integer, percent, shortDay } = format;
  const matchesLabel = dictionary.format.matches;
  const rankOf = dictionary.format.rankOf;
  const filters = parseFilters(await searchParams);
  const { source, bracket, minMatches } = filters;
  const path = `/${lang}/heroes/${slug}`;

  let data;
  try {
    const listed = await findHero(slug);
    if (!listed) notFound();
    const [meta, items, timings, matchups, roles] = await Promise.all([
      getMetaHeroes({ source, bracket, minMatches: 1 }),
      getHeroItems(listed.id, source, minMatches),
      getHeroItemTimings(listed.id, source, minMatches),
      getHeroMatchups(listed.id, source, minMatches),
      getHeroRoles(listed.id, bracket),
    ]);
    // the role in the URL; without one, the most played role of the hero
    const role = filters.allRoles
      ? undefined
      : (filters.role ?? roles.mostPlayed ?? undefined);
    const [abilities, roleItems] = await Promise.all([
      // the builds use every source: public matches are rarely parsed
      getHeroAbilities(listed.id, undefined, role),
      // every item: the items card has no minimum cost
      role ? getHeroRoleItems(listed.id, role, 0) : null,
    ]);
    data = {
      listed,
      meta,
      items,
      timings,
      matchups,
      abilities,
      roles,
      roleItems,
      role,
    };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return <p className="notice">{t.loadError}</p>;
  }
  const {
    listed,
    meta,
    items,
    timings,
    matchups,
    abilities,
    roles,
    roleItems,
    role,
  } = data;
  const hero = meta.heroes.find((other) => other.id === listed.id);
  // the place among the heroes with the minimum sample
  const ranked = meta.heroes.filter((other) => other.matches >= minMatches);
  const rank = ranked.findIndex((other) => other.id === listed.id) + 1;
  const selected = roles.positions.find((other) => other.position === role);
  const roleName = role && ROLE_NAMES[role - 1];

  // best and worst results the sample supports (Wilson bounds)
  const strongAgainst = [...matchups.enemies]
    .sort((a, b) => b.winRateLow - a.winRateLow)
    .slice(0, MATCHUPS_SHOWN);
  const weakAgainst = [...matchups.enemies]
    .sort((a, b) => a.winRateHigh - b.winRateHigh)
    .slice(0, MATCHUPS_SHOWN);
  const bestAllies = [...matchups.allies]
    .sort((a, b) => b.winRateLow - a.winRateLow)
    .slice(0, MATCHUPS_SHOWN);
  const attributes: Record<string, string> = t.attributes;
  const shared = { lang, t, format };

  return (
    <>
      <p className="breadcrumb">
        <Link href={`/${lang}/meta`}>Meta</Link> / {listed.localizedName}
      </p>
      {roles.available ? (
        <RolesBar
          lang={lang}
          name={listed.name}
          localizedName={listed.localizedName}
          roles={roles}
          path={path}
          filters={filters}
          selected={role}
        />
      ) : (
        <div className="hero-header">
          <Image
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
                {attributes[hero.primaryAttr] ?? hero.primaryAttr} ·{" "}
                {hero.roles.join(", ")}
              </p>
            )}
          </div>
        </div>
      )}
      <FilterBar lang={lang} path={path} filters={filters} />

      {selected ? (
        <>
          <p className="hint">
            {fill(t.roleHint, {
              role: roleName ?? "",
              day: roles.day ? shortDay(roles.day) : "–",
            })}
          </p>
          <RoleSummary t={t} rankOf={rankOf} format={format} role={selected} />
        </>
      ) : (
        hero && (
          <>
            <p className="hint">
              {fill(t.periodHint, {
                period: periodLabel(
                  dictionary.format,
                  source,
                  meta.publicWindowHours,
                  meta.patch?.name,
                ),
              })}
            </p>
            <Summary
              t={t}
              rankOf={rankOf}
              format={format}
              hero={hero}
              rank={rank}
              total={ranked.length}
            />
          </>
        )
      )}
      {bracket && <p className="hint">{t.rankHint}</p>}
      {!hero && !selected ? (
        <p className="notice">{t.noMatches}</p>
      ) : (
        <>
          <AbilitiesSection
            t={dictionary.abilities}
            format={format}
            data={abilities}
            roleName={roleName}
          />
          <div className="grid-2">
            {hero && (
              <Durations
                t={t}
                matchesLabel={matchesLabel}
                format={format}
                hero={hero}
              />
            )}
            {roleItems ? (
              <RoleStartingItems
                t={t}
                matchesLabel={matchesLabel}
                format={format}
                items={roleItems.startingItems}
              />
            ) : (
              <StartingItems t={t} percent={percent} items={timings.items} />
            )}
          </div>
          <div className="grid-2">
            {roleItems && roleName ? (
              <RoleItems
                t={t}
                format={format}
                items={roleItems.timings.filter(
                  (item) => item.matches >= minMatches,
                )}
                roleName={roleName}
              />
            ) : (
              <FinalItems
                t={t}
                matchesLabel={matchesLabel}
                format={format}
                items={items.items}
                matches={items.itemMatches}
              />
            )}
            <MatchupList
              {...shared}
              title={t.bestAllies}
              hint={fill(t.alliesHint, { min: minMatches })}
              matchups={bestAllies}
            />
          </div>
          {roleItems ? (
            <Timings
              t={t}
              format={format}
              items={roleItems.timings.filter(
                (item) => item.matches >= minMatches && item.isFinal,
              )}
              hint={fill(t.roleTimingsHint, { role: roleName ?? "" })}
            />
          ) : (
            <Timings
              t={t}
              format={format}
              items={timings.items.filter(
                (item) => item.isFinal && !isStartingItem(item),
              )}
              hint={fill(t.timingsHint, { matches: integer(timings.matches) })}
            />
          )}
          <div className="grid-2">
            <MatchupList
              {...shared}
              title={t.goodAgainst}
              hint={fill(t.goodAgainstHint, { min: minMatches })}
              matchups={strongAgainst}
            />
            <MatchupList
              {...shared}
              title={t.badAgainst}
              hint={t.badAgainstHint}
              matchups={weakAgainst}
            />
          </div>
          <p className="hint">
            {fill(t.deltaHint, {
              unit: POINTS[lang],
              winRate: percent(matchups.hero.winRate),
            })}
          </p>
        </>
      )}
    </>
  );
}
