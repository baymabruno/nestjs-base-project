"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import type {
  Attachment,
  Loadout,
  LoadoutAttribute,
  LoadoutImpact,
} from "@/games/battlefield6/api";

// The loadout as on the customization screen of the game: the weapon in the
// middle, each slot in a box around it, tied by a line to its place on the
// weapon, and the build effects beside it. The weapon images of GameTools
// all face left (muzzle on the left), so the places fit any weapon roughly.
// The "Customizar" tab starts from a build and lets the user pick each
// attachment among all the ones the weapon accepts.

type Attribute = LoadoutAttribute;
type Impact = LoadoutImpact;

export interface StageWeapon {
  name: string;
  image: string | null;
  /** damage up close */
  damage: number | null;
  rpm: number | null;
  magSize: number | null;
}

const BUDGET = 100;

const ATTRIBUTES: { key: Attribute; label: string }[] = [
  { key: "recoil", label: "Controle" },
  { key: "ads", label: "Mira (ADS)" },
  { key: "hipfire", label: "Hipfire" },
  { key: "range", label: "Vel. da bala" },
  { key: "magazine", label: "Recarga" },
  { key: "mobility", label: "Mobilidade" },
];

/**
 * The slots: x/y, the center of the box; ax/ay, its place on the weapon
 * (% of the stage, whose middle 60% holds the image)
 */
const SLOTS = [
  { slot: "Laser", x: 22, y: 12, ax: 37, ay: 40 },
  { slot: "Lanterna", x: 40, y: 10, ax: 43, ay: 36 },
  { slot: "Mira", x: 60, y: 10, ax: 51, ay: 31 },
  { slot: "Ergonomia", x: 88, y: 24, ax: 71, ay: 45 },
  { slot: "Boca", x: 8, y: 60, ax: 22, ay: 42 },
  { slot: "Cano", x: 22, y: 82, ax: 33, ay: 42 },
  { slot: "Empunhadura", x: 38, y: 88, ax: 39, ay: 48 },
  { slot: "Pente", x: 54, y: 90, ax: 50, ay: 65 },
  { slot: "Munição", x: 72, y: 82, ax: 56, ay: 51 },
] as const;

/** +1,5 / −1 (levels of the game: positive is always better) */
const signed = (value: number) =>
  `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)
    .toString()
    .replace(".", ",")}`;

/** the largest effect drawn to the end of a bar */
const SCALE = 6;

/** slots that always hold an attachment (the others may stay empty) */
const REQUIRED = new Set(["Mira", "Cano", "Pente", "Munição"]);

/** the tab of the user's own build */
const CUSTOM = "customizar";

/** the attachment chosen in each slot (absent: empty) */
type Picks = Record<string, string>;

/** levels rounded to half a level, as in the builds */
const half = (value: number) => Math.round(value * 2) / 2;

/** the attachment of the catalog that a build uses in each slot */
function picksOf(loadout: Loadout | undefined, catalog: Attachment[]): Picks {
  const picks: Picks = {};
  for (const option of catalog) {
    if (option.default && !(option.slot in picks))
      picks[option.slot] = option.id;
  }
  for (const chosen of loadout?.attachments ?? []) {
    const same = catalog.filter(
      (option) =>
        option.slot === chosen.slot &&
        (option.original === chosen.original || option.name === chosen.name),
    );
    const match =
      same.find((option) => option.points === chosen.points) ?? same[0];
    if (match) picks[match.slot] = match.id;
  }
  return picks;
}

/** the user's build in the shape of a recommended one */
function customLoadout(picks: Picks, catalog: Attachment[]): Loadout {
  const chosen = catalog.filter((option) => picks[option.slot] === option.id);
  const impact: LoadoutImpact = {};
  for (const { key } of ATTRIBUTES) {
    impact[key] = half(
      chosen.reduce((sum, option) => sum + (option.impact[key] ?? 0), 0),
    );
  }
  return {
    kind: CUSTOM,
    title: "Customizar",
    focus: "Monte a sua build",
    totalPoints: chosen.reduce((sum, option) => sum + option.points, 0),
    magSize: chosen.find((option) => option.magSize !== null)?.magSize ?? null,
    impact,
    attachments: chosen.map((option) => ({
      slot: option.slot,
      name: option.name,
      original: option.original,
      points: option.points,
      impact: option.impact,
      why: option.note ? `${option.note}.` : "",
    })),
  };
}

/**
 * The options of a slot in the "Customizar" tab: the ones that would pass the
 * 100 points stay disabled, as in the game
 */
function SlotOptions({
  slot,
  catalog,
  picks,
  used,
  onPick,
}: {
  slot: string;
  catalog: Attachment[];
  picks: Picks;
  used: number;
  onPick: (option: Attachment | null) => void;
}) {
  const options = catalog.filter((option) => option.slot === slot);
  const current = options.find((option) => option.id === picks[slot]);
  // the slots of the same mount are cleared by a pick here
  const mount = options[0]?.mount ?? null;
  const freed =
    (current?.points ?? 0) +
    (mount
      ? catalog
          .filter(
            (option) =>
              option.mount === mount &&
              option.slot !== slot &&
              picks[option.slot] === option.id,
          )
          .reduce((sum, option) => sum + option.points, 0)
      : 0);
  const free = BUDGET - used + freed;
  return (
    <div
      className="custom-options"
      role="listbox"
      aria-label={`Opções de ${slot}`}
    >
      {!REQUIRED.has(slot) && (
        <button
          type="button"
          role="option"
          aria-selected={!current}
          className={`custom-option ${current ? "" : "active"}`}
          onClick={() => onPick(null)}
        >
          <span className="custom-option-head">
            <span>Nenhum</span>
            <span className="loadout-cost">0</span>
          </span>
        </button>
      )}
      {options.map((option) => {
        const active = option.id === current?.id;
        const over = !active && option.points > free;
        return (
          <button
            key={option.id}
            type="button"
            role="option"
            aria-selected={active}
            disabled={over}
            title={over ? "Passa dos 100 pontos" : option.original}
            className={`custom-option ${active ? "active" : ""}`}
            onClick={() => onPick(option)}
          >
            <span className="custom-option-head">
              <span>{option.name}</span>
              <span className="loadout-cost">{option.points}</span>
            </span>
            <ImpactChips impact={option.impact} />
            {option.note && (
              <small className="custom-note">{option.note}</small>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ImpactChips({ impact }: { impact: Impact }) {
  const shown = ATTRIBUTES.filter(({ key }) => (impact[key] ?? 0) !== 0);
  if (shown.length === 0) return null;
  return (
    <span className="impact-chips">
      {shown.map(({ key, label }) => (
        <span
          key={key}
          className={`impact-chip ${(impact[key] ?? 0) > 0 ? "good" : "bad"}`}
        >
          {label} {signed(impact[key] ?? 0)}
        </span>
      ))}
    </span>
  );
}

function Stats({ loadout, weapon }: { loadout: Loadout; weapon: StageWeapon }) {
  const numbers = [
    { label: "Dano", value: weapon.damage },
    { label: "Cadência", value: weapon.rpm },
    { label: "Pente", value: loadout.magSize ?? weapon.magSize },
  ];
  return (
    <aside className="stage-stats" aria-label="Efeitos da build">
      <dl className="stage-numbers">
        {numbers.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value === null ? "–" : Math.round(value)}</dd>
          </div>
        ))}
      </dl>
      <dl className="stage-bars">
        {ATTRIBUTES.map(({ key, label }) => {
          const value = loadout.impact[key] ?? 0;
          const width = (Math.min(Math.abs(value), SCALE) / SCALE) * 50;
          return (
            <div key={key}>
              <dt>{label}</dt>
              <dd className={value > 0 ? "good" : value < 0 ? "bad" : "muted"}>
                {value === 0 ? "0" : signed(value)}
              </dd>
              <span className="stage-bar" aria-hidden="true">
                <span
                  className={value >= 0 ? "good" : "bad"}
                  style={{
                    left: value >= 0 ? "50%" : `${50 - width}%`,
                    width: `${width}%`,
                  }}
                />
              </span>
            </div>
          );
        })}
      </dl>
      <p className="stage-scale">
        Níveis do jogo, a partir da arma sem acessórios
      </p>
    </aside>
  );
}

export function LoadoutStage({
  loadouts,
  catalog,
  weapon,
}: {
  loadouts: Loadout[];
  /** every attachment of the weapon (empty: no "Customizar" tab) */
  catalog: Attachment[];
  weapon: StageWeapon;
}) {
  const [kind, setKind] = useState(loadouts[0]?.kind ?? CUSTOM);
  const [picks, setPicks] = useState<Picks>(() =>
    picksOf(loadouts[0], catalog),
  );
  const custom = kind === CUSTOM;
  const own = useMemo(() => customLoadout(picks, catalog), [picks, catalog]);
  const loadout = custom
    ? own
    : (loadouts.find((item) => item.kind === kind) ?? loadouts[0]);
  const [slot, setSlot] = useState<string>(loadout.attachments[0]?.slot ?? "");
  const selected =
    loadout.attachments.find((item) => item.slot === slot) ??
    (custom ? undefined : loadout.attachments[0]);
  const filled = Math.round(loadout.totalPoints / 10);
  // the slots this weapon has an option for
  const slotsWithOptions = new Set(catalog.map((option) => option.slot));
  const tabs = [
    ...loadouts.map((item) => ({
      kind: item.kind,
      title: item.title,
      focus: item.focus,
    })),
    ...(catalog.length
      ? [{ kind: CUSTOM, title: "Customizar", focus: "Monte a sua build" }]
      : []),
  ];

  const pick = (option: Attachment | null) => {
    setPicks((current) => {
      const next = { ...current };
      if (!option) {
        delete next[slot];
        return next;
      }
      // one slot of a shared mount at most
      if (option.mount) {
        for (const other of catalog) {
          if (other.mount === option.mount && other.slot !== option.slot) {
            delete next[other.slot];
          }
        }
      }
      next[option.slot] = option.id;
      return next;
    });
  };

  return (
    <section className="card loadout-stage-card">
      <div className="stage-head">
        <div>
          <p className="stage-kicker">Personalizar</p>
          <h2 className="stage-weapon">{weapon.name}</h2>
          <div
            className="stage-points"
            title="Pontos usados do limite de 100 (Pick 100)"
            aria-live={custom ? "polite" : undefined}
          >
            <span>
              {loadout.totalPoints}/{BUDGET}
            </span>
            <span className="stage-segments" aria-hidden="true">
              {Array.from({ length: BUDGET / 10 }, (_, index) => (
                <span key={index} className={index < filled ? "on" : ""} />
              ))}
            </span>
          </div>
        </div>
        <div className="stage-tabs" role="tablist" aria-label="Builds">
          {tabs.map((item) => (
            <button
              key={item.kind}
              type="button"
              role="tab"
              aria-selected={item.kind === loadout.kind}
              className={`${item.kind === loadout.kind ? "active" : ""} ${
                item.kind === CUSTOM ? "custom-tab" : ""
              }`}
              onClick={() => {
                setKind(item.kind);
                if (item.kind === CUSTOM) {
                  setSlot(own.attachments[0]?.slot ?? "");
                } else {
                  const build = loadouts.find(
                    (other) => other.kind === item.kind,
                  );
                  setSlot(build?.attachments[0]?.slot ?? "");
                }
              }}
            >
              <strong>{item.title}</strong>
              <small>{item.focus}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="stage-layout">
        <div className="stage">
          <svg
            className="stage-lines"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {SLOTS.map((place) => {
              const used = loadout.attachments.some(
                (item) => item.slot === place.slot,
              );
              return (
                <g
                  key={place.slot}
                  className={`${used ? "used" : ""} ${
                    (custom ? slot : selected?.slot) === place.slot
                      ? "selected"
                      : ""
                  }`}
                >
                  <line
                    x1={place.x}
                    y1={place.y}
                    x2={place.ax}
                    y2={place.ay}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              );
            })}
          </svg>
          {weapon.image && (
            <Image
              unoptimized
              className="stage-weapon-image"
              src={weapon.image}
              alt={weapon.name}
              width={512}
              height={256}
            />
          )}
          {SLOTS.map((place) => {
            const attachment = loadout.attachments.find(
              (item) => item.slot === place.slot,
            );
            const style = {
              "--x": `${place.x}%`,
              "--y": `${place.y}%`,
            } as React.CSSProperties;
            if (!attachment && custom && slotsWithOptions.has(place.slot)) {
              return (
                <button
                  key={place.slot}
                  type="button"
                  className={`stage-slot empty open ${
                    slot === place.slot ? "selected" : ""
                  }`}
                  style={style}
                  aria-pressed={slot === place.slot}
                  onClick={() => setSlot(place.slot)}
                  title="Escolher um acessório"
                >
                  <span className="stage-plus" aria-hidden="true">
                    +
                  </span>
                  <span className="stage-slot-label">{place.slot}</span>
                </button>
              );
            }
            if (!attachment) {
              return (
                <div
                  key={place.slot}
                  className="stage-slot empty"
                  style={style}
                  title={
                    custom
                      ? "Esta arma não tem acessório neste encaixe"
                      : "Sem acessório nesta build"
                  }
                >
                  <span className="stage-plus" aria-hidden="true">
                    +
                  </span>
                  <span className="stage-slot-label">{place.slot}</span>
                </div>
              );
            }
            return (
              <button
                key={place.slot}
                type="button"
                className={`stage-slot ${
                  (custom ? slot : selected?.slot) === place.slot
                    ? "selected"
                    : ""
                }`}
                style={style}
                aria-pressed={(custom ? slot : selected?.slot) === place.slot}
                onClick={() => setSlot(place.slot)}
              >
                <span className="stage-cost">{attachment.points}</span>
                <span className="stage-slot-label">{place.slot}</span>
                <span className="stage-slot-name">{attachment.name}</span>
              </button>
            );
          })}
        </div>
        <Stats loadout={loadout} weapon={weapon} />
      </div>

      {custom && (
        <div className="stage-detail custom-detail">
          <div className="loadout-item-head">
            <span className="loadout-slot">{slot || "Escolha um encaixe"}</span>
            <span className="custom-actions">
              {loadouts.map((build) => (
                <button
                  key={build.kind}
                  type="button"
                  onClick={() => setPicks(picksOf(build, catalog))}
                >
                  Copiar {build.title.toLowerCase()}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPicks(picksOf(undefined, catalog))}
              >
                Limpar
              </button>
            </span>
          </div>
          {slot && slotsWithOptions.has(slot) ? (
            <SlotOptions
              slot={slot}
              catalog={catalog}
              picks={picks}
              used={own.totalPoints}
              onPick={pick}
            />
          ) : (
            <p className="loadout-why">
              Clique num encaixe da arma para ver as opções.
            </p>
          )}
        </div>
      )}
      {!custom && selected && (
        <div className="stage-detail" aria-live="polite">
          <div className="loadout-item-head">
            <span className="loadout-slot">{selected.slot}</span>
            <span className="loadout-cost">{selected.points} pts</span>
          </div>
          <strong className="loadout-name">{selected.name}</strong>
          {selected.original && selected.original !== selected.name && (
            <span className="loadout-original" title="Nome no jogo em inglês">
              {selected.original}
            </span>
          )}
          <ImpactChips impact={selected.impact} />
          <p className="loadout-why">{selected.why}</p>
        </div>
      )}
    </section>
  );
}
