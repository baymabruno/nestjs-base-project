import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from '../../config/env.validation.js';
import { Bf6MetaWindow, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { KPM_WEIGHT, PRIOR_MINUTES } from './score.js';

const HOUR_MS = 60 * 60 * 1000;

/** Length of each window of the changes */
export const WINDOW_MS = {
  DAY: 24 * HOUR_MS,
  WEEK: 7 * 24 * HOUR_MS,
} as const;
type ChangesWindow = keyof typeof WINDOW_MS;

/**
 * A change counts in a window when its period (between two checks of the
 * player) starts inside it, with this slack: the daily checks come about 24
 * hours apart, a little more when the queue is long
 */
export const SLACK_MS = 6 * HOUR_MS;

/** Changes older than the longest window (and its slack) are not read */
export const RETENTION_MS = WINDOW_MS.WEEK + SLACK_MS + 24 * HOUR_MS;

// a player-weapon in a window counts in the pick rate from 3 minutes on
const MIN_PLAYER_SECONDS = 180;
// more kills per minute than this is not play (bots, cheats, a bad profile)
const MAX_KPM = 6;

/**
 * Rebuilds the meta of the weapons (bf6_weapon_meta_summary) for each window:
 * the totals of every player of the sample (TOTAL, the current base: it has
 * numbers from the first check on) and the changes between the checks of the
 * last 24 hours and 7 days (bf6_player_weapon_snapshots). See
 * docs/CALCULOS.md.
 */
@Injectable()
export class MetaAggregationService {
  private readonly minPlayers: number;
  private readonly minMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService<Env, true>,
  ) {
    this.minPlayers = config.get('BF6_META_MIN_PLAYERS', { infer: true });
    this.minMinutes = config.get('BF6_META_MIN_MINUTES', { infer: true });
  }

  /** Every window; returns the weapons stored in each one */
  async refresh(
    seasonStart: Date,
    now = new Date(),
  ): Promise<Record<Bf6MetaWindow, number>> {
    return {
      TOTAL: await this.refreshTotal(now),
      DAY: await this.refreshWindow(Bf6MetaWindow.DAY, seasonStart, now),
      WEEK: await this.refreshWindow(Bf6MetaWindow.WEEK, seasonStart, now),
    };
  }

  /**
   * The current base: the totals of each weapon of every player of the
   * sample with them (weapon_totals: the daily and weekly players), since
   * the start of their accounts. Replaces its rows in one transaction.
   */
  async refreshTotal(now = new Date()): Promise<number> {
    const [, inserted] = await this.prisma.$transaction([
      this.prisma.bf6WeaponMetaSummary.deleteMany({
        where: { window: Bf6MetaWindow.TOTAL },
      }),
      this.prisma.$executeRaw(
        this.query(
          'total',
          now,
          now,
          Prisma.sql`
per_player AS (
  -- the totals of each player with each weapon (missing values of totals
  -- stored before them count 0)
  SELECT player_id, weapon_id, kills, headshot_kills, shots_fired, shots_hit,
         seconds, damage, hipfire_kills, scoped_kills, multi_kills, spawns
  FROM (
    SELECT p.id AS player_id, t.key AS weapon_id,
           (t.value->>0)::bigint AS kills,
           (t.value->>1)::bigint AS headshot_kills,
           (t.value->>2)::bigint AS shots_fired,
           (t.value->>3)::bigint AS shots_hit,
           (t.value->>4)::bigint AS seconds,
           (t.value->>5)::bigint AS damage,
           COALESCE((t.value->>6)::bigint, 0) AS hipfire_kills,
           COALESCE((t.value->>7)::bigint, 0) AS scoped_kills,
           COALESCE((t.value->>8)::bigint, 0) AS multi_kills,
           COALESCE((t.value->>9)::bigint, 0) AS spawns
    FROM bf6_players p
    CROSS JOIN LATERAL jsonb_each(p.weapon_totals) AS t(key, value)
    WHERE p.priority_tier <> 'GONE'
      AND jsonb_typeof(p.weapon_totals) = 'object'
  ) totals
  -- leaves out what is not play: no time, more hits than shots, an
  -- impossible kill rate
  WHERE seconds > 0
    AND shots_hit <= shots_fired
    AND kills <= seconds / 60.0 * ${MAX_KPM}
),`,
        ),
      ),
    ]);
    return inserted;
  }

  /**
   * One window: the last 24 hours or 7 days until now, never before the
   * start of the season. Replaces its rows in one transaction.
   */
  async refreshWindow(
    window: ChangesWindow,
    seasonStart: Date,
    now = new Date(),
  ): Promise<number> {
    const start = new Date(
      Math.max(now.getTime() - WINDOW_MS[window], seasonStart.getTime()),
    );
    const maxSeconds = (WINDOW_MS[window] + SLACK_MS) / 1000;
    const [, inserted] = await this.prisma.$transaction([
      this.prisma.bf6WeaponMetaSummary.deleteMany({ where: { window } }),
      this.prisma.$executeRaw(
        this.query(
          window === 'DAY' ? '24h' : '7d',
          start,
          now,
          Prisma.sql`
changes AS (
  -- the changes checked in the window whose period started in it (a player
  -- checked weekly does not count in the last 24 hours), never before the
  -- start of the season
  SELECT s.player_id, s.weapon_id, s.d_kills, s.d_headshot_kills,
         s.d_shots_fired, s.d_shots_hit, s.d_seconds, s.d_damage,
         s.d_hipfire_kills, s.d_scoped_kills, s.d_multi_kills, s.d_spawns
  FROM bf6_player_weapon_snapshots s
  WHERE s.taken_at > ${start} AND s.taken_at <= ${now}
    AND s.period_start >= ${new Date(start.getTime() - SLACK_MS)}
    AND s.period_start >= ${seasonStart}
),
per_player AS (
  -- each player with each weapon in the window: (now − start of the window)
  SELECT player_id, weapon_id,
         SUM(d_kills)::bigint AS kills,
         SUM(d_headshot_kills)::bigint AS headshot_kills,
         SUM(d_shots_fired)::bigint AS shots_fired,
         SUM(d_shots_hit)::bigint AS shots_hit,
         SUM(d_seconds)::bigint AS seconds,
         SUM(d_damage)::bigint AS damage,
         SUM(d_hipfire_kills)::bigint AS hipfire_kills,
         SUM(d_scoped_kills)::bigint AS scoped_kills,
         SUM(d_multi_kills)::bigint AS multi_kills,
         SUM(d_spawns)::bigint AS spawns
  FROM changes
  GROUP BY player_id, weapon_id
  -- leaves out what is not play: no time, more time than the window, more
  -- hits than shots, an impossible kill rate
  HAVING SUM(d_seconds) > 0
     AND SUM(d_seconds) <= ${maxSeconds}
     AND SUM(d_shots_hit) <= SUM(d_shots_fired)
     AND SUM(d_kills) <= SUM(d_seconds) / 60.0 * ${MAX_KPM}
),`,
        ),
      ),
    ]);
    return inserted;
  }

  /**
   * The aggregation query, after the CTE per_player (one row per player and
   * weapon: the changes in a window, or the totals). For a window, the
   * changes of a player-weapon whose periods are inside it add up to (totals
   * now − totals at the start of the window): the comparison of the snapshot
   * now with the one 24 hours or 7 days ago, without keeping every snapshot.
   */
  private query(
    windowValue: '24h' | '7d' | 'total',
    start: Date,
    end: Date,
    perPlayer: Prisma.Sql,
  ): Prisma.Sql {
    return Prisma.sql`
WITH ${perPlayer}
sample AS (
  -- the players with any change in the window and the totals of all weapons
  SELECT COUNT(DISTINCT player_id) AS players,
         SUM(seconds) AS seconds,
         SUM(kills) AS kills,
         SUM(kills)::float8 / NULLIF(SUM(seconds) / 60.0, 0) AS mean_kpm
  FROM per_player
),
per_weapon AS (
  SELECT weapon_id,
         COUNT(*) FILTER (WHERE seconds >= ${MIN_PLAYER_SECONDS}) AS players,
         SUM(kills) AS kills,
         SUM(headshot_kills) AS headshot_kills,
         SUM(shots_fired) AS shots_fired,
         SUM(shots_hit) AS shots_hit,
         SUM(seconds) AS seconds,
         SUM(damage) AS damage,
         SUM(hipfire_kills) AS hipfire_kills,
         SUM(scoped_kills) AS scoped_kills,
         -- the lives and multikills only of the players that have them (the
         -- totals stored before them count 0): with their own kills
         SUM(multi_kills) FILTER (WHERE spawns > 0) AS multi_kills,
         SUM(spawns) AS spawns,
         SUM(kills) FILTER (WHERE spawns > 0) AS life_kills
  FROM per_player
  GROUP BY weapon_id
),
rated AS (
  SELECT w.*, s.players AS sample_players, s.mean_kpm,
         w.seconds / 60.0 AS minutes,
         w.players::float8 / NULLIF(s.players, 0) AS pick_rate,
         w.seconds::float8 / NULLIF(s.seconds, 0) AS usage_rate,
         w.kills::float8 / NULLIF(w.seconds / 60.0, 0) AS kpm,
         -- the kills per minute pulled toward the average: as if the weapon
         -- had PRIOR_MINUTES more minutes at the average
         (w.kills + ${PRIOR_MINUTES} * COALESCE(s.mean_kpm, 0))
           / (w.seconds / 60.0 + ${PRIOR_MINUTES}) AS adjusted_kpm,
         w.shots_hit::float8 / NULLIF(w.shots_fired, 0) AS accuracy,
         w.headshot_kills::float8 / NULLIF(w.kills, 0) AS headshot_rate,
         -- enough players and minutes to be ranked
         (w.players >= ${this.minPlayers}
           AND w.seconds / 60.0 >= ${this.minMinutes}) AS significant
  FROM per_weapon w CROSS JOIN sample s
),
raw AS (
  -- ln of the usage (%) plus the adjusted kills per minute above or below
  -- the average (score.ts)
  SELECT *,
         CASE WHEN significant THEN
           LN(GREATEST(usage_rate * 100, 1e-6))
           + ${KPM_WEIGHT} * (adjusted_kpm / NULLIF(mean_kpm, 0) - 1)
         END AS raw_score
  FROM rated
),
scored AS (
  -- stretched between 0 (the lowest) and 99 (the highest) of the window
  SELECT *,
         CASE WHEN raw_score IS NULL THEN NULL
              WHEN MAX(raw_score) OVER () = MIN(raw_score) OVER () THEN 50
              ELSE ROUND(99 * (raw_score - MIN(raw_score) OVER ())
                / (MAX(raw_score) OVER () - MIN(raw_score) OVER ()))
         END::smallint AS score
  FROM raw
)
INSERT INTO bf6_weapon_meta_summary (
  "window", weapon_id, window_start, window_end, players, sample_players,
  minutes, kills, headshot_kills, hipfire_kills, scoped_kills, multi_kills,
  spawns, life_kills, shots_fired, shots_hit, damage, pick_rate,
  usage_rate, kpm, adjusted_kpm, accuracy, headshot_rate, significant, score,
  tier, computed_at
)
SELECT ${windowValue}::bf6_meta_window, weapon_id, ${start}, ${end},
       players, sample_players, minutes, kills, headshot_kills, hipfire_kills,
       scoped_kills, COALESCE(multi_kills, 0), spawns, COALESCE(life_kills, 0),
       shots_fired, shots_hit, damage, COALESCE(pick_rate, 0), COALESCE(usage_rate, 0),
       COALESCE(kpm, 0), COALESCE(adjusted_kpm, 0), accuracy, headshot_rate,
       significant, score,
       CASE WHEN score >= 80 THEN 'S' WHEN score >= 61 THEN 'A'
            WHEN score >= 50 THEN 'B' WHEN score >= 35 THEN 'C'
            WHEN score IS NOT NULL THEN 'D' END,
       ${end}
FROM scored
-- only the weapons of the catalog (the profiles that brought them)
WHERE weapon_id IN (SELECT id FROM bf6_weapons)`;
  }
}
