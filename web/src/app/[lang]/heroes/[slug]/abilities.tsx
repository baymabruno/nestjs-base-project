import Image from "next/image";
import type {
  Ability,
  HeroAbilities,
  SkillBuild,
  TalentOption,
} from "@/lib/api";
import { fill, rich, type Dictionary } from "@/i18n/dictionaries";
import { abilityImage, type Format } from "@/lib/format";

type Texts = Dictionary["abilities"];

function AbilityIcon({
  t,
  ability,
  level,
}: {
  t: Texts;
  ability: Ability | null;
  level: number;
}) {
  const name = ability?.displayName ?? ability?.name ?? t.unknown;
  return (
    <figure className="ability" title={fill(t.level, { level, name })}>
      {ability && !ability.isTalent ? (
        <Image
          src={abilityImage(ability.name)}
          alt={name}
          width={44}
          height={44}
        />
      ) : (
        // talents have no icon
        <span className="ability-talent" aria-label={name}>
          T
        </span>
      )}
      <figcaption>{level}</figcaption>
    </figure>
  );
}

function Build({
  t,
  format: { integer, percent },
  build,
}: {
  t: Texts;
  format: Format;
  build: SkillBuild;
}) {
  return (
    <div className="build">
      <div className="build-stats">
        {fill(t.buildStats, {
          matches: integer(build.matches),
          winRate: percent(build.winRate),
          pickRate: percent(build.pickRate),
        })}
      </div>
      <div className="build-abilities">
        {build.abilities.map((ability, index) => (
          <AbilityIcon
            key={index}
            t={t}
            ability={ability}
            level={index + 1}
          />
        ))}
      </div>
    </div>
  );
}

function TalentCell({
  t,
  percent,
  option,
  tag,
  chosen,
}: {
  t: Texts;
  percent: Format["percent"];
  option?: TalentOption;
  tag?: string;
  chosen: boolean;
}) {
  if (!option) return <div className="talent" />;
  return (
    <div className={`talent${chosen ? " talent-chosen" : ""}`}>
      <div className="talent-name">{option.displayName ?? option.name}</div>
      <div className="talent-stats">
        {rich(t.talentStats, {
          pickRate: percent(option.pickRate),
          winRate: (
            <span
              className={
                option.winRate !== null && option.winRate >= 0.5 ? "good" : ""
              }
            >
              {percent(option.winRate)}
            </span>
          ),
        })}
      </div>
      {tag && <div className="talent-tag">{tag}</div>}
    </div>
  );
}

type Tag = "main" | "mostPicked" | "bestWinRate";

/** Tags of the two options: one may be both the most picked and the best */
function tagsOf([left, right]: TalentOption[]): [Tag?, Tag?] {
  if (!left || !right || left.matches + right.matches === 0) return [];
  const picked = left.matches >= right.matches ? 0 : 1;
  const rates = [left.winRate ?? 0, right.winRate ?? 0];
  const best = rates[0] >= rates[1] ? 0 : 1;
  const tags: [Tag?, Tag?] = [];
  if (picked === best) tags[picked] = "main";
  else {
    tags[picked] = "mostPicked";
    tags[best] = "bestWinRate";
  }
  return tags;
}

export function AbilitiesSection({
  t,
  format,
  data,
  roleName,
}: {
  t: Texts;
  format: Format;
  data: HeroAbilities;
  /** the talents are of this role (empty: every role) */
  roleName?: string;
}) {
  const { skillBuild, talents } = data;
  // only the most played build: the others have small samples
  const [build] = skillBuild.builds;
  return (
    <div className="card">
      <h2>{t.title}</h2>
      <p className="hint">
        {fill(t.hint, { matches: format.integer(skillBuild.matches) })}
      </p>
      {build ? (
        <Build t={t} format={format} build={build} />
      ) : (
        <p className="muted">{t.noBuild}</p>
      )}

      <h2>{t.talentTree}</h2>
      {!talents.available ? (
        <p className="muted">{t.noTalents}</p>
      ) : (
        <>
          <p className="hint">
            {roleName
              ? fill(t.roleTalentsHint, { role: roleName })
              : t.talentsHint}
          </p>
          <div className="talent-tree">
            {talents.tiers.map((tier) => {
              const [left, right] = tier.options;
              const tags = tagsOf(tier.options);
              const label = { main: t.mainPick, mostPicked: t.mostPicked, bestWinRate: t.bestWinRate };
              return (
                <div key={tier.level} className="talent-row">
                  <TalentCell
                    t={t}
                    percent={format.percent}
                    option={left}
                    tag={tags[0] && label[tags[0]]}
                    chosen={tags[0] === "main"}
                  />
                  <div className="talent-level">
                    <span>{tier.level}</span>
                  </div>
                  <TalentCell
                    t={t}
                    percent={format.percent}
                    option={right}
                    tag={tags[1] && label[tags[1]]}
                    chosen={tags[1] === "main"}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
