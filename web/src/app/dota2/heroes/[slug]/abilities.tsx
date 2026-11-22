import Image from "next/image";
import { SourceTag } from "@/games/dota2/components/source-tag";
import { Network, Sparkles } from "lucide-react";
import type { Ability, HeroAbilities, TalentOption } from "@/games/dota2/api";
import { abilityImage, talentTreeIcon } from "@/games/dota2/format";
import { integer, percent } from "@/lib/format";

const LEVELS = 10;

interface AbilityRow {
  /** the ability; null: the talents */
  ability: Ability | null;
  name: string;
  /** levels (1-based) where it is skilled */
  levels: number[];
}

/**
 * The abilities of the build, in the order they are first skilled; every
 * talent shares one row (they have no icon)
 */
function abilityRows(abilities: (Ability | null)[]): AbilityRow[] {
  const rows = new Map<string, AbilityRow>();
  abilities.forEach((ability, index) => {
    const talent = !ability || ability.isTalent;
    const key = talent ? "talent" : ability.name;
    const row = rows.get(key) ?? {
      ability: talent ? null : ability,
      name: talent ? "Talento" : (ability.displayName ?? ability.name),
      levels: [],
    };
    row.levels.push(index + 1);
    rows.set(key, row);
  });
  return [...rows.values()];
}

/** The most common skill build: each ability and the levels it is skilled */
export function AbilitiesCard({ data }: { data: HeroAbilities }) {
  const { skillBuild } = data;
  // only the most played build: the others have small samples
  const [build] = skillBuild.builds;
  const levels = Array.from({ length: LEVELS }, (_, index) => index + 1);
  return (
    <div className="card" id="habilidades">
      <h2>
        <Sparkles className="title-icon" aria-hidden="true" />
        Habilidades
        <SourceTag
          label="patch · todas"
          detail={`A sequência mais usada nos ${LEVELS} primeiros níveis, entre as ${integer(skillBuild.matches)} partidas com a ordem conhecida: todas as funções, quase todas profissionais, do patch inteiro (OpenDota).`}
        />
      </h2>
      {!build ? (
        <p className="muted">
          Ainda não há partidas com a ordem de habilidades deste herói.
        </p>
      ) : (
        <>
          <dl className="kpi-strip skill-stats">
            <div className="hero-kpi">
              <dt>Win rate</dt>
              <dd className={build.winRate >= 0.5 ? "good" : "bad"}>
                {percent(build.winRate)}
              </dd>
            </div>
            <div className="hero-kpi">
              <dt>Partidas</dt>
              <dd>{integer(build.matches)}</dd>
            </div>
            <div
              className="hero-kpi"
              title={`Das ${integer(skillBuild.matches)} partidas com a ordem conhecida`}
            >
              <dt>Uso</dt>
              <dd>{percent(build.pickRate)}</dd>
            </div>
          </dl>
          <div
            className="skill-grid"
            role="table"
            aria-label="Sequência de habilidades"
          >
            <div className="skill-grid-row skill-grid-head" role="row">
              <span role="columnheader">Nível</span>
              {levels.map((level) => (
                <span key={level} role="columnheader">
                  {level}
                </span>
              ))}
            </div>
            {abilityRows(build.abilities).map((row) => {
              const skilled = new Set(row.levels);
              return (
                <div
                  key={row.ability?.name ?? "talent"}
                  className="skill-grid-row"
                  role="row"
                  title={`${row.name}: níveis ${row.levels.join(", ")}`}
                >
                  <span className="skill-grid-name" role="rowheader">
                    {row.ability ? (
                      <Image
                        unoptimized
                        src={abilityImage(row.ability.name)}
                        alt=""
                        width={34}
                        height={34}
                      />
                    ) : (
                      <span className="skill-talent" aria-hidden="true">
                        T
                      </span>
                    )}
                    <span>{row.name}</span>
                  </span>
                  {levels.map((level) => (
                    <span
                      key={level}
                      role="cell"
                      className={skilled.has(level) ? "on" : undefined}
                    >
                      {skilled.has(level) ? level : ""}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** One side of a talent level: the name and the win rate */
function TalentSide({
  option,
  picked,
  best,
  side,
}: {
  option?: TalentOption;
  /** the side picked the most */
  picked: boolean;
  /** the side of the highest win rate */
  best: boolean;
  side: "left" | "right";
}) {
  if (!option) return <div className={`talent-side ${side}`} />;
  const rate = option.winRate;
  return (
    <div
      className={`talent-side ${side}${picked ? " picked" : ""}${best ? " best" : ""}`}
      title={`${integer(option.matches)} partidas`}
    >
      <span className="talent-name">{option.displayName ?? option.name}</span>
      <span className="talent-stats">
        {option.pickRate !== null && (
          <span className="talent-pick">
            {percent(option.pickRate, 0)} escolha
          </span>
        )}
        <span
          className={`talent-win${best ? " best" : ""} ${rate === null ? "" : rate < 0.5 ? "bad" : "good"}`}
        >
          {rate === null ? "sem dados" : `${percent(rate)} WR`}
        </span>
      </span>
    </div>
  );
}

// the leaf of each level and side in the icon of the Dota 2 client
// (73 x 77): the area lit, [x, y, width, height], off the stem and the other
// leaves; it is also kept inside the ring
const LEAVES: Record<number, Record<"left" | "right", number[]>> = {
  25: { left: [18, 8, 16.5, 15], right: [38.5, 8, 13.5, 15] },
  // the base of the leaves of 25 comes down along the stem
  20: { left: [4, 23, 28, 13], right: [41, 23, 28, 13] },
  15: { left: [4, 37, 30.5, 12], right: [38.5, 37, 30.5, 12] },
  10: { left: [4, 53, 30.5, 11], right: [38.5, 53, 30.5, 11] },
};

/**
 * The talent tree of the Dota 2 client (the icon on the Steam CDN, used as a
 * mask), with the leaf of the level lit on the side of the highest win rate,
 * as in the client and in the STRATZ
 */
function TalentTree({
  level,
  side,
}: {
  level: number;
  /** the side lit; null: none (no matches) */
  side: "left" | "right" | null;
}) {
  const mask = `talent-tree-${level}`;
  const leaf = LEAVES[level];
  return (
    <svg
      className="talent-tree-icon"
      viewBox="0 0 73 77"
      width="50"
      height="53"
      aria-hidden="true"
    >
      <defs>
        {/* inside the ring of the icon */}
        <clipPath id={`${mask}-inside`}>
          <circle cx="36.5" cy="38.5" r="33" />
        </clipPath>
        <mask id={mask}>
          <image href={talentTreeIcon} width="73" height="77" />
        </mask>
      </defs>
      <rect
        width="73"
        height="77"
        className="tree-base"
        mask={`url(#${mask})`}
      />
      {side && leaf && (
        <rect
          x={leaf[side][0]}
          y={leaf[side][1]}
          width={leaf[side][2]}
          height={leaf[side][3]}
          className="tree-lit"
          mask={`url(#${mask})`}
          clipPath={`url(#${mask}-inside)`}
        />
      )}
    </svg>
  );
}

/** The talent tree of the role (STRATZ) */
export function TalentsCard({
  data,
  roleName,
}: {
  data: HeroAbilities;
  /** the talents are of this role (empty: every role) */
  roleName?: string;
}) {
  const { talents } = data;
  return (
    <div className="card" id="talentos">
      <h2>
        <Network className="title-icon" aria-hidden="true" />
        Talentos
        <SourceTag
          label={roleName ? "7d · função" : "7d · todas"}
          detail={`Partidas ranqueadas da última semana${roleName ? ` jogando de ${roleName}` : ""} (STRATZ; Divine e Immortal juntos: o STRATZ não separa os dois nesses dados): a taxa de escolha de cada lado no nível e a win rate. Na árvore, a folha em laranja aponta o melhor lado, o de maior win rate.`}
        />
      </h2>
      {!talents.available ? (
        <p className="muted">
          Os dados de talentos ainda não estão disponíveis.
        </p>
      ) : (
        <>
          <div className="talent-tree">
            {talents.tiers.map((tier) => {
              const [left, right] = tier.options;
              const total = (left?.matches ?? 0) + (right?.matches ?? 0);
              const leftShare = total > 0 ? (left?.matches ?? 0) / total : 0.5;
              const leftRate = left?.winRate ?? null;
              const rightRate = right?.winRate ?? null;
              // a side without data (a talent new in the patch): the sides
              // cannot be compared
              const complete = tier.options.every(
                (option) => option.pickRate !== null,
              );
              // the best side to pick: the highest win rate
              const best: "left" | "right" | null =
                !complete || (leftRate === null && rightRate === null)
                  ? null
                  : (leftRate ?? -1) >= (rightRate ?? -1)
                    ? "left"
                    : "right";
              return (
                <div key={tier.level} className="talent-row">
                  <div className="talent-sides">
                    <TalentSide
                      option={left}
                      picked={
                        complete
                          ? total > 0 && leftShare >= 0.5
                          : (left?.matches ?? 0) > 0
                      }
                      best={best === "left"}
                      side="left"
                    />
                    <span
                      className="talent-level"
                      title={`Nível ${tier.level}`}
                    >
                      <TalentTree level={tier.level} side={best} />
                      <span>{tier.level}</span>
                    </span>
                    <TalentSide
                      option={right}
                      picked={
                        complete
                          ? total > 0 && leftShare < 0.5
                          : (right?.matches ?? 0) > 0
                      }
                      best={best === "right"}
                      side="right"
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {talents.tiers.some((tier) =>
            tier.options.some((option) => option.pickRate === null),
          ) && (
            <p className="hint talent-note">
              Talentos novos no patch ainda sem dados no STRATZ: nesses níveis,
              sem a divisão das escolhas nem o melhor lado.
            </p>
          )}
        </>
      )}
    </div>
  );
}
